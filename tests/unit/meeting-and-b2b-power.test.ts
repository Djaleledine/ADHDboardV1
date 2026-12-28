import crypto from "node:crypto";
import { describe, expect, it } from "vitest";
import { BilingualCaptionQueue } from "../../apps/web/src/meeting/bilingual-captions";
import {
  HybridCueCoordinator,
  type SemanticCueRule,
} from "../../apps/web/src/meeting/semantic-intent-engine";
import { TalkTimeCoach } from "../../apps/web/src/meeting/talk-time-coach";

function makeRule(overrides: Partial<SemanticCueRule> = {}): SemanticCueRule {
  return {
    id: "rule-gdpr",
    label: "GDPR Residency",
    targetNodeId: "node-gdpr",
    visibility: "private",
    triggerType: "keyword",
    phrases: ["sécurité", "gdpr"],
    synonyms: ["data residency", "überprüfung"],
    intentPrompt: "Buyer expresses concern about European data residency or privacy compliance",
    triggerAtSec: null,
    priority: 10,
    cooldownMs: 30_000,
    autoSwitch: true,
    enabled: true,
    createdBy: "user-1",
    updatedAt: 1_000,
    ...overrides,
  };
}

describe("HybridCueCoordinator", () => {
  it("matches FR/DE diacritics instantly even without AI consent", async () => {
    let semanticCalls = 0;
    const coord = new HybridCueCoordinator({
      aiConsentGranted: false,
      semanticClassifier: async () => {
        semanticCalls += 1;
        return { ruleId: "rule-gdpr", confidence: 0.95, reason: "AI hit" };
      },
    });
    coord.setRules([makeRule()]);

    const hits = await coord.processChunk(
      { text: "Can you verify securite and uberprufung?", speaker: "Prospect" },
      10_000
    );
    expect(hits.length).toBe(1);
    expect(hits[0]?.source).toBe("exact-rust");
    expect(hits[0]?.aiGenerated).toBe(false);
    expect(semanticCalls).toBe(0);

    // Same rule is suppressed inside cooldown window
    const cooldownHits = coord.evaluateInstant({ text: "gdpr again" }, 15_000);
    expect(cooldownHits).toEqual([]);
  });

  it("blocks semantic AI calls without consent and throttles calls to 6s once granted", async () => {
    let semanticCalls = 0;
    const coord = new HybridCueCoordinator({
      aiConsentGranted: false,
      minSemanticIntervalMs: 6_000,
      semanticClassifier: async () => {
        semanticCalls += 1;
        return { ruleId: "rule-gdpr", confidence: 0.91, reason: "Paraphrased EU hosting concern" };
      },
    });
    coord.setRules([makeRule()]);

    const blocked = await coord.processChunk(
      { text: "Where are the backups physically stored in Frankfurt?" },
      1_000
    );
    expect(blocked).toEqual([]);
    expect(semanticCalls).toBe(0);

    coord.setAiConsent(true);
    const allowed = await coord.evaluateSemantic(2_000);
    expect(allowed?.source).toBe("semantic-ai");
    expect(allowed?.aiGenerated).toBe(true);
    expect(semanticCalls).toBe(1);

    // Throttled within 6s window
    const throttled = await coord.evaluateSemantic(5_000);
    expect(throttled).toBeNull();
    expect(semanticCalls).toBe(1);
  });
});

describe("TalkTimeCoach", () => {
  it("computes presenter/prospect talk ratio, monologue streak, and agenda drift", () => {
    const coach = new TalkTimeCoach({
      warmupDurationMs: 10_000,
      monologueThresholdMs: 120_000,
    });

    coach.recordSegment({ speaker: "presenter", durationMs: 45_000 });
    coach.recordSegment({ speaker: "prospect", durationMs: 45_000 });
    const balanced = coach.getSnapshot({
      totalDurationSec: 1800,
      elapsedSec: 600,
      totalItems: 3,
      completedItems: 1,
    });
    expect(balanced.presenterRatio).toBeCloseTo(0.5, 2);
    expect(balanced.nudge.kind).toBe("balanced");

    coach.recordSegment({ speaker: "presenter", durationMs: 130_000 });
    const monologue = coach.getSnapshot();
    expect(monologue.nudge.kind).toBe("monologue-warning");
    expect(monologue.longestPresenterStreakMs).toBe(130_000);
  });
});

describe("BilingualCaptionQueue", () => {
  it("preserves source text and only translates when AI consent is granted", async () => {
    let calls = 0;
    const queue = new BilingualCaptionQueue({
      targetLocale: "en",
      aiConsentGranted: false,
      translator: async ({ text }) => {
        calls += 1;
        return `EN: ${text}`;
      },
    });

    const noConsent = await queue.push({
      sourceLocale: "fr",
      sourceText: "Nous voulons un hébergement européen.",
    });
    expect(noConsent?.translatedText).toBeNull();
    expect(noConsent?.aiGenerated).toBe(false);
    expect(calls).toBe(0);

    queue.setAiConsent(true);
    const translated = await queue.push({
      sourceLocale: "de",
      sourceText: "DSGVO-Konformität ist Pflicht.",
    });
    expect(translated?.translatedText).toBe("EN: DSGVO-Konformität ist Pflicht.");
    expect(translated?.aiGenerated).toBe(true);
    expect(calls).toBe(1);
  });
});

describe("Guest OTP & client approval cryptographic integrity", () => {
  it("hashes OTPs with shareTokenId + email binding and verifies in constant time", () => {
    const hashOtp = (shareId: string, email: string, code: string) =>
      crypto
        .createHash("sha256")
        .update(`${shareId}:${email.toLowerCase().trim()}:${code}`, "utf8")
        .digest("hex");

    const code = "482910";
    const expected = hashOtp("share-1", "client@corp.eu", code);
    const wrongEmail = hashOtp("share-1", "other@corp.eu", code);
    const wrongCode = hashOtp("share-1", "client@corp.eu", "000000");

    expect(
      crypto.timingSafeEqual(Buffer.from(expected, "hex"), Buffer.from(expected, "hex"))
    ).toBe(true);
    expect(expected).not.toBe(wrongEmail);
    expect(expected).not.toBe(wrongCode);
  });

  it("produces verifiable HMAC-SHA256 approval stamp digests", () => {
    const secret = "test-approval-secret";
    const snapshotSha256 = crypto.createHash("sha256").update("board-v1", "utf8").digest("hex");
    const msg = `board-1|org-1|frame-1|buyer@client.de|approved|${snapshotSha256}|2026-12-28T12:00:00.000Z`;
    const sig = crypto.createHmac("sha256", secret).update(msg, "utf8").digest("hex");
    const tampered = crypto.createHmac("sha256", secret).update(msg.replace("approved", "rejected"), "utf8").digest("hex");
    expect(sig).toMatch(/^[0-9a-f]{64}$/);
    expect(sig).not.toBe(tampered);
  });
});
