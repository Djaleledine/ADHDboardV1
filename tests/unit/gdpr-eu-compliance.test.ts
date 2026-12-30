import { describe, expect, it } from "vitest";
import {
  getMessages,
  resolveAppLocale,
  SUPPORTED_LOCALES,
  t,
} from "../../apps/web/src/i18n";
import { HybridCueCoordinator } from "../../apps/web/src/meeting/semantic-intent-engine";
import { eraseUserAccount, ErasureError } from "../../apps/web/src/lib/privacy/erasure";
import { exportUserDataBundle } from "../../apps/web/src/lib/privacy/export";

function collectLeafKeys(obj: unknown, prefix = ""): string[] {
  if (!obj || typeof obj !== "object") return [];
  return Object.entries(obj as Record<string, unknown>)
    .flatMap(([key, value]) => {
      const next = prefix ? `${prefix}.${key}` : key;
      return value && typeof value === "object" ? collectLeafKeys(value, next) : [next];
    })
    .sort();
}

describe("Task 7 EU compliance: 5-language i18n parity", () => {
  it("defines identical key trees across en, fr, de, es, and nl with negotiation and fallback", () => {
    expect([...SUPPORTED_LOCALES]).toEqual(["en", "fr", "de", "es", "nl"]);
    const enKeys = collectLeafKeys(getMessages("en"));
    expect(enKeys.length).toBeGreaterThan(80);

    for (const locale of ["fr", "de", "es", "nl"] as const) {
      expect(collectLeafKeys(getMessages(locale))).toEqual(enKeys);
    }

    expect(resolveAppLocale(null, "fr-FR,fr;q=0.9,en;q=0.8")).toBe("fr");
    expect(resolveAppLocale(null, "de-AT;q=0.7,es-ES;q=0.9")).toBe("es");
    expect(resolveAppLocale("nl", "en-US")).toBe("nl");
    expect(resolveAppLocale(null, "ja-JP")).toBe("en");

    expect(t("fr", "billing.cancelSubscription")).toBe("Résilier l'abonnement");
    expect(t("de", "demo.takeControl")).toBe("Jetzt übernehmen");
    expect(t("es", "privacy.eraseButton")).toBe("Eliminar cuenta permanentemente");
    expect(t("nl", "common.euResidencyBadge")).toContain("EU");
    expect(t("fr", "nonexistent.missing.key")).toBe("nonexistent.missing.key");
  });
});

describe("Task 7 GDPR Art. 15/20 export & Art. 17 erasure", () => {
  it("filters private boards of other members in GDPR export and records completed dsar_jobs row", async () => {
    const capturedBoardSql: string[] = [];
    const pool = {
      async query<R = Record<string, unknown>>(sql: string) {
        if (sql.includes("FROM boards b")) {
          capturedBoardSql.push(sql);
          return { rows: [{ id: "b1", title: "Public Board", visibility: "workspace" }] as unknown as R[] };
        }
        if (sql.includes("FROM users")) {
          return { rows: [{ id: "u-1", email: "clara@paris.fr", name: "Clara" }] as unknown as R[] };
        }
        if (sql.includes("INSERT INTO dsar_jobs")) {
          return { rows: [{ id: "dsar-export-1" }] as unknown as R[] };
        }
        return { rows: [] as unknown as R[] };
      },
    };

    const bundle = await exportUserDataBundle(pool, "u-1");
    expect(bundle.schemaVersion).toBe("1.0");
    expect(bundle.gdprArticles).toEqual(["Art. 15", "Art. 20"]);
    expect(bundle.dsarJobId).toBe("dsar-export-1");
    expect(bundle.boards).toHaveLength(1);
    expect(capturedBoardSql[0]).toContain("b.visibility <> 'private'");
    expect(capturedBoardSql[0]).toContain("om.role IN ('owner', 'admin')");
  });

  it("blocks erasure with 409 ownership_transfer_required when user is sole owner of shared org", async () => {
    const pool = {
      async query<R = Record<string, unknown>>(sql: string) {
        if (sql.includes("FROM users")) {
          return { rows: [{ id: "u-owner", email: "owner@acme.eu", deleted_at: null }] as unknown as R[] };
        }
        if (sql.includes("m_self.role = 'owner'")) {
          return {
            rows: [{ org_id: "org-shared", org_name: "Acme Europe", member_count: 4 }] as unknown as R[],
          };
        }
        return { rows: [] as unknown as R[], rowCount: 0 };
      },
    };

    let soleOwnerErr: unknown;
    try {
      await eraseUserAccount(pool, "u-owner", "owner@acme.eu");
    } catch (err) {
      soleOwnerErr = err;
    }
    expect(soleOwnerErr).toBeInstanceOf(ErasureError);
    expect(soleOwnerErr).toMatchObject({
      status: 409,
      code: "ownership_transfer_required",
    });
    expect((soleOwnerErr as ErasureError).blockingOrgs).toHaveLength(1);
  });

  it("rejects mismatched confirmation email and transactionally revokes tokens on eligible erasure", async () => {
    const executedSql: string[] = [];
    const pool = {
      async query<R = Record<string, unknown>>(sql: string) {
        executedSql.push(sql.trim());
        if (sql.includes("FROM users")) {
          return { rows: [{ id: "u-2", email: "lukas@berlin.de", deleted_at: null }] as unknown as R[] };
        }
        if (sql.includes("m_self.role = 'owner'")) {
          return { rows: [] as unknown as R[] };
        }
        if (sql.includes("UPDATE sessions")) return { rows: [] as unknown as R[], rowCount: 3 };
        if (sql.includes("UPDATE ws_tickets")) return { rows: [] as unknown as R[], rowCount: 2 };
        if (sql.includes("UPDATE board_share_tokens")) return { rows: [] as unknown as R[], rowCount: 1 };
        if (sql.includes("INSERT INTO dsar_jobs")) return { rows: [{ id: "dsar-erase-1" }] as unknown as R[], rowCount: 1 };
        return { rows: [] as unknown as R[], rowCount: 0 };
      },
    };

    await expect(eraseUserAccount(pool, "u-2", "wrong@berlin.de")).rejects.toBeInstanceOf(
      ErasureError
    );
    await expect(eraseUserAccount(pool, "u-2", "wrong@berlin.de")).rejects.toMatchObject({
      status: 400,
      code: "email_confirmation_mismatch",
    });

    executedSql.length = 0;
    const receipt = await eraseUserAccount(pool, "u-2", "LUKAS@BERLIN.DE");
    expect(receipt.status).toBe("completed");
    expect(receipt.dsarJobId).toBe("dsar-erase-1");
    expect(receipt.sessionsRevoked).toBe(3);
    expect(receipt.wsTicketsRevoked).toBe(2);
    expect(receipt.shareTokensRevoked).toBe(1);
    expect(executedSql.includes("BEGIN")).toBe(true);
    expect(executedSql.includes("COMMIT")).toBe(true);
    expect(executedSql.some((s) => s.includes("DELETE FROM user_credentials"))).toBe(true);
    expect(executedSql.some((s) => s.includes("DELETE FROM webauthn_credentials"))).toBe(true);
    expect(executedSql.some((s) => s.includes("UPDATE users"))).toBe(true);
  });
});

describe("Task 7 EU AI Act Art. 50 consent gating", () => {
  it("blocks cloud semantic LLM calls when aiConsentGranted is false and allows when granted", async () => {
    let semanticCalls = 0;
    const rule = {
      id: "rule-sec",
      label: "EU Security Objection",
      targetNodeId: "card-security",
      visibility: "private" as const,
      triggerType: "keyword" as const,
      phrases: ["gdpr", "residency"],
      synonyms: ["sovereignty"],
      triggerAtSec: null,
      priority: 1,
      cooldownMs: 10_000,
      autoSwitch: false,
      enabled: true,
      createdBy: "u-1",
      updatedAt: 1_000,
      intentPrompt: "Customer asks where customer data is hosted",
    };

    const unconsented = new HybridCueCoordinator({
      aiConsentGranted: false,
      minSemanticIntervalMs: 1_000,
      semanticClassifier: async () => {
        semanticCalls += 1;
        return { ruleId: "rule-sec", confidence: 0.94, reason: "Hosting question" };
      },
    });
    unconsented.setRules([rule]);
    const blocked = await unconsented.processChunk(
      { text: "Could you explain which country hosts our files?" },
      10_000
    );
    expect(semanticCalls).toBe(0);
    expect(blocked).toHaveLength(0);

    const consented = new HybridCueCoordinator({
      aiConsentGranted: true,
      minSemanticIntervalMs: 1_000,
      semanticClassifier: async () => {
        semanticCalls += 1;
        return { ruleId: "rule-sec", confidence: 0.94, reason: "Hosting question" };
      },
    });
    consented.setRules([rule]);
    const allowed = await consented.processChunk(
      { text: "Could you explain which country hosts our files?" },
      10_000
    );
    expect(semanticCalls).toBe(1);
    expect(allowed).toHaveLength(1);
    expect(allowed[0]?.aiGenerated).toBe(true);
    expect(allowed[0]?.source).toBe("semantic-ai");
  });
});
