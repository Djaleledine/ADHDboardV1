import { z } from "zod";
import { validateCueRule, type CallCueRule } from "@velocanvas/sync";
import { authErrorResponse, requireSession } from "@/lib/auth/session";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { assertSafeExternalUrl, SsrfBlockedError } from "@/lib/security/ssrf";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const AI_RATE_LIMIT = 10;
const AI_RATE_WINDOW_MS = 60_000;

const CueDeckRequestSchema = z.object({
  provider: z.enum(["mistral", "openai", "anthropic", "gemini", "ollama"]).default("mistral"),
  apiKey: z.string().trim().min(1).max(512).optional(),
  baseUrl: z.string().trim().max(512).optional(),
  model: z.string().trim().min(1).max(128).optional(),
  brief: z.string().trim().min(1).max(16_000),
  existingNodeTitles: z.array(z.string().max(200)).max(200).default([]),
});

type CueDeckProvider = z.infer<typeof CueDeckRequestSchema>["provider"];

const KNOWN_PROVIDER_BASE_URLS: Record<Exclude<CueDeckProvider, "ollama">, string> = {
  mistral: "https://api.mistral.ai/v1",
  openai: "https://api.openai.com/v1",
  anthropic: "https://api.anthropic.com/v1",
  gemini: "https://generativelanguage.googleapis.com/v1beta",
};

const KNOWN_PROVIDER_ORIGINS: Record<Exclude<CueDeckProvider, "ollama">, string> = {
  mistral: "https://api.mistral.ai",
  openai: "https://api.openai.com",
  anthropic: "https://api.anthropic.com",
  gemini: "https://generativelanguage.googleapis.com",
};

const GeneratedCardSchema = z.object({
  title: z.string().trim().min(1).max(120),
  type: z.enum(["sticky", "markdown", "checklist"]).default("sticky"),
  body: z.string().max(4_000).default(""),
});

const SYSTEM_PROMPT = [
  "You are an assistant that generates concise meeting cue cards and trigger rules for VeloCanvas.",
  "Respond with STRICT JSON ONLY (no prose) matching this shape:",
  '{"cards":[{"title":"string","type":"sticky|markdown|checklist","body":"string"}],"rules":[{"id":"string","label":"string","targetNodeId":"string","visibility":"team","triggerType":"keyword|time|both","phrases":["string"],"synonyms":["string"],"triggerAtSec":null,"priority":10,"cooldownMs":5000,"autoSwitch":true,"enabled":true}]}',
  "Keep cards scannable and crisp. Do not invent private secrets.",
].join("\n");

function parseAllowedOriginsEnv(raw: string | undefined): string[] {
  if (!raw) return [];
  const origins: string[] = [];
  for (const part of raw.split(",")) {
    const trimmed = part.trim();
    if (!trimmed || trimmed === "*") continue;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") continue;
      if (parsed.username || parsed.password) continue;
      origins.push(parsed.origin);
    } catch {
      // Ignore malformed env entries
    }
  }
  return origins;
}

function buildUserPrompt(brief: string, existingNodeTitles: string[]): string {
  const titlesSection =
    existingNodeTitles.length > 0
      ? `\nExisting board cards:\n${existingNodeTitles.map((t) => `- ${t}`).join("\n")}\n`
      : "";
  return `Meeting brief:\n${brief}${titlesSection}\nReturn JSON with 3-8 cards and corresponding cue rules.`;
}

/**
 * Extracts and parses a JSON object from an LLM completion, stripping optional
 * markdown code fences (` ```json ... ``` `) and surrounding chatter.
 */
function extractJsonObject(rawText: string): unknown {
  const trimmed = rawText.trim();
  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fencedMatch?.[1]?.trim() ?? trimmed;

  try {
    return JSON.parse(candidate);
  } catch {
    const firstBrace = candidate.indexOf("{");
    const lastBrace = candidate.lastIndexOf("}");
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
    }
    throw new Error("LLM response did not contain valid JSON");
  }
}

export async function POST(req: Request): Promise<Response> {
  const allowAnonymousDev =
    process.env.NODE_ENV !== "production" && process.env.ALLOW_ANONYMOUS_AI_PROXY === "true";

  let rateLimitSubject: string;
  if (!allowAnonymousDev) {
    try {
      const session = await requireSession(req);
      rateLimitSubject = session.userId;
    } catch (err) {
      return authErrorResponse(err);
    }
  } else {
    const forwarded = req.headers.get("x-forwarded-for");
    const clientIp = forwarded ? forwarded.split(",")[0]!.trim() : "dev-local";
    rateLimitSubject = `anon:${clientIp}`;
  }

  const rateLimit = await checkRateLimit(
    `ai:${rateLimitSubject}`,
    AI_RATE_LIMIT,
    AI_RATE_WINDOW_MS
  );
  if (!rateLimit.allowed) {
    const retryAfterSec = Math.max(1, Math.ceil((rateLimit.resetAt - Date.now()) / 1000));
    return Response.json(
      {
        error: "rate_limited",
        message: "Rate limit exceeded for AI cue-deck generation (10 requests per minute).",
      },
      {
        status: 429,
        headers: {
          "Retry-After": String(retryAfterSec),
          "X-RateLimit-Remaining": "0",
          "X-RateLimit-Reset": String(Math.ceil(rateLimit.resetAt / 1000)),
          "Cache-Control": "no-store",
        },
      }
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return Response.json(
      { error: "invalid_json", message: "Invalid JSON body" },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const parsed = CueDeckRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return Response.json(
      {
        error: "invalid_input",
        message: parsed.error.issues[0]?.message ?? "Invalid cue-deck request",
      },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const { provider, apiKey, baseUrl, model, brief, existingNodeTitles } = parsed.data;

  if (provider !== "ollama" && !apiKey) {
    return Response.json(
      {
        error: "missing_api_key",
        message: `Provider "${provider}" requires a BYOK apiKey`,
      },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const configuredOllama = process.env.OLLAMA_BASE_URL?.trim() || "";
  const envAllowedOrigins = parseAllowedOriginsEnv(process.env.AI_ALLOWED_BASE_URLS);

  if (provider === "ollama" && !configuredOllama && envAllowedOrigins.length === 0) {
    return Response.json(
      {
        error: "ollama_not_configured",
        message: "Ollama is disabled unless OLLAMA_BASE_URL is configured on the server",
      },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const targetBase = (
    baseUrl ??
    (provider === "ollama" ? configuredOllama : KNOWN_PROVIDER_BASE_URLS[provider])
  ).replace(/\/+$/, "");

  let parsedTarget: URL;
  try {
    parsedTarget = new URL(targetBase);
  } catch {
    return Response.json(
      { error: "ssrf_blocked", message: "Invalid baseUrl syntax" },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (
    (parsedTarget.protocol !== "http:" && parsedTarget.protocol !== "https:") ||
    parsedTarget.username ||
    parsedTarget.password
  ) {
    return Response.json(
      { error: "ssrf_blocked", message: "Blocked baseUrl scheme or embedded credentials" },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  // Enforce explicit origin allowlist: only the selected provider's known origin,
  // server-configured AI_ALLOWED_BASE_URLS, or server-configured OLLAMA_BASE_URL.
  const allowedOrigins = new Set<string>(envAllowedOrigins);
  if (provider === "ollama") {
    for (const ollamaOrigin of parseAllowedOriginsEnv(configuredOllama)) {
      allowedOrigins.add(ollamaOrigin);
    }
  } else {
    allowedOrigins.add(KNOWN_PROVIDER_ORIGINS[provider]);
  }

  if (!allowedOrigins.has(parsedTarget.origin)) {
    return Response.json(
      {
        error: "base_url_not_allowed",
        message: "Requested baseUrl origin is not permitted for this provider",
      },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  // SSRF guard: strictly blocks metadata/private IPs & DNS rebinding.
  // Loopback/private Ollama is allowed ONLY when OLLAMA_BASE_URL is server-configured.
  let safeBaseUrl: URL;
  try {
    safeBaseUrl = await assertSafeExternalUrl(targetBase, {
      allowOllamaLocal: provider === "ollama" && Boolean(configuredOllama),
      ollamaBaseUrl: configuredOllama || undefined,
      allowedOrigins: envAllowedOrigins,
    });
  } catch (err) {
    const message =
      err instanceof SsrfBlockedError ? `Blocked baseUrl host: ${err.message}` : "Blocked baseUrl host";
    return Response.json(
      { error: "ssrf_blocked", message },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const userPrompt = buildUserPrompt(brief, existingNodeTitles);
  const timeoutSignal = AbortSignal.timeout(30_000);
  const cleanBase = safeBaseUrl.toString().replace(/\/+$/, "");

  try {
    let completionText = "";

    if (provider === "mistral" || provider === "openai") {
      const isMistral = provider === "mistral";
      const res = await fetch(`${cleanBase}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: model ?? (isMistral ? "mistral-small-latest" : "gpt-4o-mini"),
          response_format: { type: "json_object" },
          temperature: 0.3,
          messages: [
            { role: "system", content: SYSTEM_PROMPT },
            { role: "user", content: userPrompt },
          ],
        }),
        redirect: "error",
        signal: timeoutSignal,
      });
      if (!res.ok) {
        return Response.json(
          {
            error: "upstream_llm_error",
            message: `${isMistral ? "Mistral" : "OpenAI"} API returned HTTP ${res.status}`,
          },
          { status: 502, headers: { "Cache-Control": "no-store" } }
        );
      }
      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      completionText = data.choices?.[0]?.message?.content ?? "";
    } else if (provider === "anthropic") {
      const res = await fetch(`${cleanBase}/messages`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": apiKey!,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model: model ?? "claude-3-5-sonnet-latest",
          max_tokens: 2048,
          system: SYSTEM_PROMPT,
          messages: [{ role: "user", content: userPrompt }],
        }),
        redirect: "error",
        signal: timeoutSignal,
      });
      if (!res.ok) {
        return Response.json(
          { error: "upstream_llm_error", message: `Anthropic API returned HTTP ${res.status}` },
          { status: 502 }
        );
      }
      const data = (await res.json()) as {
        content?: Array<{ type?: string; text?: string }>;
      };
      completionText =
        data.content?.find((c) => c.type === "text" && typeof c.text === "string")?.text ?? "";
    } else if (provider === "gemini") {
      const resolvedModel = encodeURIComponent(model ?? "gemini-2.0-flash");
      const endpoint = `${cleanBase}/models/${resolvedModel}:generateContent`;
      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey!,
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
          contents: [{ role: "user", parts: [{ text: userPrompt }] }],
          generationConfig: { responseMimeType: "application/json", temperature: 0.3 },
        }),
        redirect: "error",
        signal: timeoutSignal,
      });
      if (!res.ok) {
        return Response.json(
          { error: "upstream_llm_error", message: `Gemini API returned HTTP ${res.status}` },
          { status: 502 }
        );
      }
      const data = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      completionText = data.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
    } else {
      // Local or self-hosted Ollama
      const res = await fetch(`${cleanBase}/api/chat`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: model ?? "llama3.1",
          stream: false,
          format: "json",
          messages: [
            { role: "system", content: SYSTEM_PROMPT },
            { role: "user", content: userPrompt },
          ],
        }),
        redirect: "error",
        signal: timeoutSignal,
      });
      if (!res.ok) {
        return Response.json(
          { error: "upstream_llm_error", message: `Ollama returned HTTP ${res.status}` },
          { status: 502 }
        );
      }
      const data = (await res.json()) as {
        message?: { content?: string };
        response?: string;
      };
      completionText = data.message?.content ?? data.response ?? "";
    }

    let extracted: unknown;
    try {
      extracted = extractJsonObject(completionText);
    } catch {
      return Response.json(
        { error: "invalid_llm_json", message: "Provider response did not contain valid JSON" },
        { status: 502 }
      );
    }

    const obj =
      extracted && typeof extracted === "object" && !Array.isArray(extracted)
        ? (extracted as { cards?: unknown; rules?: unknown })
        : {};

    const rawCards = Array.isArray(obj.cards) ? obj.cards : [];
    const cards: Array<{ title: string; type: "sticky" | "markdown" | "checklist"; body: string }> = [];
    for (const c of rawCards.slice(0, 20)) {
      const checked = GeneratedCardSchema.safeParse(c);
      if (checked.success) {
        cards.push(checked.data);
      }
    }

    const rawRules = Array.isArray(obj.rules) ? obj.rules : [];
    const rules: CallCueRule[] = [];
    for (const r of rawRules.slice(0, 40)) {
      const validated = validateCueRule(r);
      if (validated) {
        rules.push({ ...validated, visibility: "team" });
      }
    }

    return Response.json(
      { cards, rules },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    if (err instanceof DOMException && err.name === "TimeoutError") {
      return Response.json(
        { error: "llm_timeout", message: "AI provider request timed out after 30s" },
        { status: 504 }
      );
    }
    return Response.json(
      { error: "llm_request_failed", message: "Failed to generate cue deck" },
      { status: 502 }
    );
  }
}
