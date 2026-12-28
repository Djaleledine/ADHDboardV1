export type EmailLocale = "en" | "fr" | "de" | "es" | "nl";

export const SUPPORTED_EMAIL_LOCALES: readonly EmailLocale[] = ["en", "fr", "de", "es", "nl"] as const;
const BREVO_EU_ENDPOINT = "https://api.brevo.com/v3/smtp/email";

export function normalizeEmailLocale(raw?: string | null): EmailLocale {
  if (!raw) return "en";
  const prefix = raw.trim().toLowerCase().slice(0, 2);
  if (prefix === "fr" || prefix === "de" || prefix === "es" || prefix === "nl") {
    return prefix;
  }
  return "en";
}

export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function parseSender(rawFrom: string): { name: string; email: string } {
  const trimmed = rawFrom.trim();
  const match = trimmed.match(/^(.+?)\s*<([^>]+)>$/);
  if (match?.[1] && match[2]) {
    return {
      name: match[1].trim().replace(/^"|"$/g, ""),
      email: match[2].trim(),
    };
  }
  return {
    name: "VeloCanvas EU",
    email: trimmed || "no-reply@velocanvas.eu",
  };
}

export interface RenderedEmailTemplate {
  subject: string;
  text: string;
  html: string;
}

const MAGIC_LINK_COPY: Record<
  EmailLocale,
  {
    subject: string;
    greeting: string;
    cta: string;
    expiry: (mins: number) => string;
    ignore: string;
  }
> = {
  en: {
    subject: "Sign in to VeloCanvas",
    greeting: "Click the link below to sign in to VeloCanvas.",
    cta: "Sign in to VeloCanvas",
    expiry: (m) => `This link expires in ${m} minutes and can only be used once.`,
    ignore: "If you did not request this email, you can safely ignore it.",
  },
  fr: {
    subject: "Connectez-vous à VeloCanvas",
    greeting: "Cliquez sur le lien ci-dessous pour vous connecter à VeloCanvas.",
    cta: "Se connecter à VeloCanvas",
    expiry: (m) => `Ce lien expire dans ${m} minutes et ne peut être utilisé qu'une seule fois.`,
    ignore: "Si vous n'êtes pas à l'origine de cette demande, vous pouvez ignorer cet e-mail.",
  },
  de: {
    subject: "Bei VeloCanvas anmelden",
    greeting: "Klicken Sie auf den folgenden Link, um sich bei VeloCanvas anzumelden.",
    cta: "Bei VeloCanvas anmelden",
    expiry: (m) => `Dieser Link läuft in ${m} Minuten ab und kann nur einmal verwendet werden.`,
    ignore: "Wenn Sie diese E-Mail nicht angefordert haben, können Sie sie ignorieren.",
  },
  es: {
    subject: "Inicia sesión en VeloCanvas",
    greeting: "Haz clic en el enlace de abajo para iniciar sesión en VeloCanvas.",
    cta: "Iniciar sesión en VeloCanvas",
    expiry: (m) => `Este enlace caduca en ${m} minutos y solo se puede usar una vez.`,
    ignore: "Si no solicitaste este correo, puedes ignorarlo con seguridad.",
  },
  nl: {
    subject: "Log in bij VeloCanvas",
    greeting: "Klik op de onderstaande link om in te loggen bij VeloCanvas.",
    cta: "Inloggen bij VeloCanvas",
    expiry: (m) => `Deze link verloopt over ${m} minuten en kan slechts één keer worden gebruikt.`,
    ignore: "Als u deze e-mail niet heeft aangevraagd, kunt u deze negeren.",
  },
};

export function renderMagicLinkEmailTemplate(params: {
  verifyUrl: string;
  expiresMinutes?: number;
  locale?: string | null;
}): RenderedEmailTemplate {
  const locale = normalizeEmailLocale(params.locale);
  const copy = MAGIC_LINK_COPY[locale];
  const mins = params.expiresMinutes ?? 15;
  const escapedUrl = escapeHtml(params.verifyUrl);

  return {
    subject: copy.subject,
    text: `${copy.greeting}\n\n${params.verifyUrl}\n\n${copy.expiry(mins)}\n${copy.ignore}`,
    html: [
      `<div style="font-family:system-ui,-apple-system,sans-serif;max-width:520px;margin:0 auto;padding:24px;color:#0f172a;">`,
      `<h2 style="margin:0 0 12px;font-size:20px;">VeloCanvas</h2>`,
      `<p style="margin:0 0 20px;line-height:1.5;">${escapeHtml(copy.greeting)}</p>`,
      `<p style="margin:0 0 20px;"><a href="${escapedUrl}" style="display:inline-block;padding:12px 20px;background:#2563eb;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:600;">${escapeHtml(copy.cta)}</a></p>`,
      `<p style="margin:0 0 8px;font-size:13px;color:#475569;">${escapeHtml(copy.expiry(mins))}</p>`,
      `<p style="margin:0;font-size:12px;color:#64748b;">${escapeHtml(copy.ignore)}</p>`,
      `</div>`,
    ].join(""),
  };
}

const WELCOME_COPY: Record<EmailLocale, { subject: string; body: (name: string) => string }> = {
  en: {
    subject: "Welcome to VeloCanvas (EU)",
    body: (name) => `Hi ${name}, your VeloCanvas workspace is ready with EU data residency.`,
  },
  fr: {
    subject: "Bienvenue sur VeloCanvas (UE)",
    body: (name) => `Bonjour ${name}, votre espace VeloCanvas est prêt avec un hébergement 100 % européen.`,
  },
  de: {
    subject: "Willkommen bei VeloCanvas (EU)",
    body: (name) => `Hallo ${name}, Ihr VeloCanvas-Arbeitsbereich mit EU-Datenresidenz ist einsatzbereit.`,
  },
  es: {
    subject: "Bienvenido a VeloCanvas (UE)",
    body: (name) => `Hola ${name}, tu espacio de VeloCanvas está listo con residencia de datos en la UE.`,
  },
  nl: {
    subject: "Welkom bij VeloCanvas (EU)",
    body: (name) => `Hallo ${name}, uw VeloCanvas-werkruimte met EU-dataresidentie is klaar voor gebruik.`,
  },
};

export function renderWelcomeEmailTemplate(params: {
  name: string;
  dashboardUrl: string;
  locale?: string | null;
}): RenderedEmailTemplate {
  const locale = normalizeEmailLocale(params.locale);
  const copy = WELCOME_COPY[locale];
  const msg = copy.body(params.name || "there");
  return {
    subject: copy.subject,
    text: `${msg}\n\n${params.dashboardUrl}`,
    html: `<div style="font-family:system-ui,sans-serif;max-width:520px;margin:0 auto;padding:24px;color:#0f172a;"><h2>VeloCanvas</h2><p>${escapeHtml(msg)}</p><p><a href="${escapeHtml(params.dashboardUrl)}">${escapeHtml(params.dashboardUrl)}</a></p></div>`,
  };
}

export function renderGuestOtpEmailTemplate(params: {
  code: string;
  boardTitle: string;
  expiresMinutes?: number;
  locale?: string | null;
}): RenderedEmailTemplate {
  const locale = normalizeEmailLocale(params.locale);
  const mins = params.expiresMinutes ?? 10;
  const subjects: Record<EmailLocale, string> = {
    en: `Verification code for ${params.boardTitle}`,
    fr: `Code de vérification pour ${params.boardTitle}`,
    de: `Bestätigungscode für ${params.boardTitle}`,
    es: `Código de verificación para ${params.boardTitle}`,
    nl: `Verificatiecode voor ${params.boardTitle}`,
  };
  const bodyLines: Record<EmailLocale, string> = {
    en: `Your one-time code is ${params.code}. It expires in ${mins} minutes.`,
    fr: `Votre code à usage unique est ${params.code}. Il expire dans ${mins} minutes.`,
    de: `Ihr Einmalcode lautet ${params.code}. Er läuft in ${mins} Minuten ab.`,
    es: `Tu código de un solo uso es ${params.code}. Caduca en ${mins} minutos.`,
    nl: `Uw eenmalige code is ${params.code}. Deze verloopt over ${mins} minuten.`,
  };
  const line = bodyLines[locale];
  return {
    subject: subjects[locale],
    text: line,
    html: `<div style="font-family:system-ui,sans-serif;max-width:520px;margin:0 auto;padding:24px;color:#0f172a;"><p>${escapeHtml(line)}</p><p style="font-size:28px;letter-spacing:4px;font-weight:700;">${escapeHtml(params.code)}</p></div>`,
  };
}

export interface SendEuEmailInput {
  to: string;
  toName?: string;
  subject: string;
  text: string;
  html: string;
  locale?: string | null;
  tags?: string[];
}

export interface SendEuEmailResult {
  delivered: boolean;
  mode: "brevo-eu" | "dev-log";
  messageId?: string;
}

/**
 * Sends transactional email via the Brevo EU REST API (`https://api.brevo.com/v3/smtp/email`).
 * Outside production, safely falls back to structured console logging if `BREVO_API_KEY` is absent.
 */
export async function sendEuEmail(input: SendEuEmailInput): Promise<SendEuEmailResult> {
  const apiKey = process.env.BREVO_API_KEY?.trim();
  const fromRaw =
    process.env.EMAIL_FROM?.trim() ||
    process.env.SMTP_FROM?.trim() ||
    "VeloCanvas <no-reply@velocanvas.eu>";
  const sender = parseSender(fromRaw);

  if (!apiKey) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("BREVO_API_KEY must be configured to send transactional emails in production");
    }
    const locale = normalizeEmailLocale(input.locale);
    console.info(
      `[velocanvas-eu-mailer][dev-log][${locale}] to=${input.to} subject="${input.subject}"`
    );
    return { delivered: true, mode: "dev-log" };
  }

  const res = await fetch(BREVO_EU_ENDPOINT, {
    method: "POST",
    headers: {
      accept: "application/json",
      "content-type": "application/json",
      "api-key": apiKey,
    },
    body: JSON.stringify({
      sender,
      to: [
        input.toName
          ? { email: input.to, name: input.toName }
          : { email: input.to },
      ],
      subject: input.subject,
      textContent: input.text,
      htmlContent: input.html,
      ...(input.tags && input.tags.length > 0 ? { tags: input.tags } : {}),
    }),
    signal: AbortSignal.timeout(10_000),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Brevo EU API request failed (${res.status}): ${errText.slice(0, 240)}`);
  }

  const data = (await res.json().catch(() => ({}))) as { messageId?: string };
  return {
    delivered: true,
    mode: "brevo-eu",
    ...(typeof data.messageId === "string" ? { messageId: data.messageId } : {}),
  };
}
