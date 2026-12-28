import { z } from "zod";
import { authErrorResponse, requireSession } from "@/lib/auth/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const AutoPrepSchema = z.object({
  meetingTitle: z.string().trim().min(1).max(200),
  startAt: z.string().trim().max(64).optional(),
  attendees: z.array(z.string().trim().email().max(254)).max(50).default([]),
  accountDomain: z.string().trim().max(120).optional(),
  rfpSummary: z.string().trim().max(12_000).optional(),
  locale: z.enum(["en", "fr", "de", "es", "nl"]).default("en"),
});

function sanitizeDomain(raw?: string): string | null {
  if (!raw) return null;
  const cleaned = raw.trim().toLowerCase().replace(/^https?:\/\//, "").split("/")[0] ?? "";
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(cleaned)) return null;
  return cleaned;
}

function extractHighlights(text: string): string[] {
  const keywords = [
    "gdpr",
    "rgpd",
    "dsgvo",
    "sso",
    "saml",
    "soc2",
    "iso",
    "budget",
    "price",
    "pricing",
    "timeline",
    "migration",
    "security",
    "hosting",
    "eu",
    "on-premise",
    "air-gapped",
    "sla",
  ];
  const lower = text.toLowerCase();
  return keywords.filter((kw) => lower.includes(kw)).slice(0, 6);
}

export async function POST(req: Request): Promise<Response> {
  try {
    const session = await requireSession(req);
    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      return Response.json(
        { error: "invalid_json", message: "Invalid JSON body" },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    const parsed = AutoPrepSchema.safeParse(rawBody);
    if (!parsed.success) {
      return Response.json(
        { error: "invalid_input", message: parsed.error.issues[0]?.message ?? "Invalid auto-prep payload" },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    const data = parsed.data;
    const domain = sanitizeDomain(data.accountDomain);
    const rfpText = data.rfpSummary ?? "";
    const detectedTopics = extractHighlights(rfpText);
    const accountLabel = domain ?? data.meetingTitle;
    const now = Date.now();

    const cards = [
      {
        id: `prep-agenda-${now}`,
        type: "checklist" as const,
        title: `Agenda · ${data.meetingTitle}`,
        x: 80,
        y: 80,
        width: 340,
        height: 260,
        items: [
          { id: `ag-1`, text: "Confirm goals & success criteria (3 min)", done: false },
          { id: `ag-2`, text: `Discovery around ${accountLabel} workflow (10 min)`, done: false },
          { id: `ag-3`, text: "Live spatial walkthrough & objection check (12 min)", done: false },
          { id: `ag-4`, text: "Next steps, timeline & decision owners (5 min)", done: false },
        ],
      },
      {
        id: `prep-account-${now}`,
        type: "markdown" as const,
        title: `Account Brief · ${accountLabel}`,
        x: 460,
        y: 80,
        width: 360,
        height: 260,
        markdown: [
          `**Account:** ${accountLabel}`,
          data.startAt ? `**Scheduled:** ${data.startAt}` : null,
          data.attendees.length > 0 ? `**Attendees:** ${data.attendees.join(", ")}` : null,
          detectedTopics.length > 0
            ? `**Detected RFP Themes:** ${detectedTopics.join(", ")}`
            : "**Detected RFP Themes:** Standard EU Discovery",
          rfpText
            ? `\n> ${rfpText.slice(0, 420)}${rfpText.length > 420 ? "…" : ""}`
            : "\n_Add account notes or paste an RFP summary to enrich this brief._",
        ]
          .filter(Boolean)
          .join("\n"),
      },
      {
        id: `prep-gdpr-${now}`,
        type: "sticky" as const,
        title: "Objection · EU Sovereignty & GDPR",
        x: 80,
        y: 380,
        width: 340,
        height: 210,
        text: "100% EU compute & storage (Vercel fra1, Railway ams, EU Postgres/S3). Zero US trackers, Art. 28 DPA ready, optional air-gapped Docker Compose with local Ollama.",
      },
      {
        id: `prep-roi-${now}`,
        type: "sticky" as const,
        title: "Objection · Pricing & Consolidation ROI",
        x: 460,
        y: 380,
        width: 360,
        height: 210,
        text: "Team €12/seat/mo (€10 annual) · Business €22/seat/mo (SSO, White-Label, DLP, EU AI Only). Replaces separate whiteboard + docs + battlecard tools in one spatial OS.",
      },
    ];

    const rules = [
      {
        id: `prep-rule-gdpr-${now}`,
        label: "EU Sovereignty & GDPR",
        targetNodeId: `prep-gdpr-${now}`,
        visibility: "private" as const,
        triggerType: "keyword" as const,
        phrases: ["gdpr", "rgpd", "dsgvo", "data residency", "hosting", "sovereignty"],
        synonyms: ["privacy", "dpa", "compliance", "securite", "sicherheit"],
        intentPrompt: "Prospect raises data residency, GDPR, privacy, or EU compliance concerns",
        triggerAtSec: null,
        priority: 20,
        cooldownMs: 30_000,
        autoSwitch: true,
        enabled: true,
        createdBy: session.userId,
        updatedAt: now,
      },
      {
        id: `prep-rule-price-${now}`,
        label: "Pricing & Discount",
        targetNodeId: `prep-roi-${now}`,
        visibility: "private" as const,
        triggerType: "keyword" as const,
        phrases: ["price", "pricing", "budget", "discount", "cost", "tarif", "preis"],
        synonyms: ["expensive", "annual", "seat", "euro", "quote", "devis"],
        intentPrompt: "Prospect hesitates on pricing, budget approval, or asks for a discount",
        triggerAtSec: null,
        priority: 15,
        cooldownMs: 30_000,
        autoSwitch: true,
        enabled: true,
        createdBy: session.userId,
        updatedAt: now,
      },
    ];

    return Response.json(
      {
        account: {
          domain,
          label: accountLabel,
          detectedTopics,
          locale: data.locale,
        },
        cards,
        rules,
        aiGenerated: false,
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return authErrorResponse(err);
  }
}
