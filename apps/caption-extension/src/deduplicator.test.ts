import { describe, expect, it } from "vitest";
import {
  CaptionDeduplicator,
  sanitizeCaptionText,
  sanitizeSpeaker,
} from "./deduplicator";
import {
  BRIDGE_PROTOCOL_VERSION,
  BRIDGE_SOURCE,
  generateNonce,
  isMeetingOrigin,
  isPageToExtensionMessage,
  normalizeBridgeOrigin,
  normalizeNonce,
  originToMatchPattern,
  timingSafeEqualString,
} from "./messages";

describe("CaptionDeduplicator", () => {
  it("emits initial caption with monotonic sequence id and platform metadata", () => {
    const dedup = new CaptionDeduplicator("meet");
    const chunk = dedup.ingest("Alice", "Welcome everyone", 1000);

    expect(chunk).not.toBeNull();
    expect(chunk?.id).toBe("meet-1");
    expect(chunk?.seq).toBe(1);
    expect(chunk?.speaker).toBe("Alice");
    expect(chunk?.text).toBe("Welcome everyone");
    expect(chunk?.fullText).toBe("Welcome everyone");
    expect(chunk?.isFinal).toBe(false);
    expect(chunk?.tsMs).toBe(1000);
    expect(chunk?.platform).toBe("meet");
  });

  it("suppresses identical rolling updates and punctuation/case-only revisions", () => {
    const dedup = new CaptionDeduplicator("teams");

    const first = dedup.ingest("Bob", "Let's discuss SOC 2", 1000);
    expect(first?.text).toBe("Let's discuss SOC 2");

    expect(dedup.ingest("Bob", "Let's discuss SOC 2", 1100)).toBeNull();
    expect(dedup.ingest("Bob", "let's discuss soc 2.", 1200)).toBeNull();
    expect(dedup.ingest("Bob", "Let's discuss SOC 2!", 1300)).toBeNull();
    expect(dedup.getLastSequence()).toBe(1);
  });

  it("emits only incremental word deltas as a caption grows", () => {
    const dedup = new CaptionDeduplicator("meet");

    expect(dedup.ingest("Alice", "Hello", 1000)?.text).toBe("Hello");
    expect(dedup.ingest("Alice", "Hello everyone", 1200)?.text).toBe("everyone");
    const third = dedup.ingest("Alice", "Hello everyone, let's check pricing", 1400);
    expect(third?.seq).toBe(3);
    expect(third?.text).toBe("let's check pricing");
    expect(third?.fullText).toBe("Hello everyone, let's check pricing");
  });

  it("emits the completed word token when a live caption grows mid-word", () => {
    const dedup = new CaptionDeduplicator("meet");

    expect(dedup.ingest("Alice", "Let's check pri", 1000)?.text).toBe("Let's check pri");
    const updated = dedup.ingest("Alice", "Let's check pricing", 1150);
    expect(updated?.text).toBe("pricing");
    expect(updated?.fullText).toBe("Let's check pricing");
  });

  it("handles rolling window left-shifts without re-emitting overlapping words", () => {
    const dedup = new CaptionDeduplicator("teams");

    expect(dedup.ingest("Alice", "alpha beta gamma", 1000)?.text).toBe("alpha beta gamma");
    const shifted = dedup.ingest("Alice", "beta gamma delta epsilon", 1300);
    expect(shifted?.text).toBe("delta epsilon");
  });

  it("suppresses momentary DOM flicker shrinks", () => {
    const dedup = new CaptionDeduplicator("meet");

    expect(dedup.ingest("Alice", "We need enterprise pricing details", 1000)?.text).toBe(
      "We need enterprise pricing details",
    );
    expect(dedup.ingest("Alice", "We need enterprise", 1100)).toBeNull();
    expect(dedup.ingest("Alice", "We need enterprise pricing details", 1200)).toBeNull();
  });

  it("emits full text on speaker switch and suppresses immediate stale replay", () => {
    const dedup = new CaptionDeduplicator("meet");

    const alice = dedup.ingest("Alice", "Any questions about timeline", 1000);
    expect(alice?.speaker).toBe("Alice");
    expect(alice?.seq).toBe(1);

    const bob = dedup.ingest("Bob", "Yes, what about security review", 2000);
    expect(bob?.speaker).toBe("Bob");
    expect(bob?.text).toBe("Yes, what about security review");
    expect(bob?.seq).toBe(2);

    // Stale re-render of Alice's line within duplicate window is suppressed.
    expect(dedup.ingest("Alice", "Any questions about timeline", 3000)).toBeNull();

    // After duplicate window expires, a genuine repeat is emitted.
    const later = dedup.ingest("Alice", "Any questions about timeline", 20_000);
    expect(later?.speaker).toBe("Alice");
    expect(later?.seq).toBe(3);
  });

  it("strips control characters, zero-width spaces, and ignores empty/punctuation captions", () => {
    expect(sanitizeCaptionText("\u0000Hello\u200B  world\n\t!")).toBe("Hello world !");
    expect(sanitizeSpeaker("  Alice Smith:  ")).toBe("Alice Smith");
    expect(sanitizeSpeaker("\u200B  ")).toBe("Speaker");

    const dedup = new CaptionDeduplicator("teams");
    expect(dedup.ingest("Alice", "", 1000)).toBeNull();
    expect(dedup.ingest("Alice", "   \u0007\u200B  ", 1100)).toBeNull();
    expect(dedup.ingest("Alice", "... --- !", 1200)).toBeNull();

    const valid = dedup.ingest("", "\u200BEnterprise\tpricing\u0000plan", 1300);
    expect(valid?.speaker).toBe("Speaker");
    expect(valid?.text).toBe("Enterprise pricing plan");
  });

  it("finalizes active utterance and resets sequence state cleanly", () => {
    const dedup = new CaptionDeduplicator("meet");

    expect(dedup.finalize(1000)).toBeNull();
    expect(dedup.ingest("Alice", "Closing thoughts", 1000)?.seq).toBe(1);

    const finalized = dedup.finalize(1500);
    expect(finalized?.isFinal).toBe(true);
    expect(finalized?.text).toBe("");
    expect(finalized?.fullText).toBe("Closing thoughts");
    expect(finalized?.seq).toBe(2);

    // Calling finalize twice does not emit duplicate markers.
    expect(dedup.finalize(1600)).toBeNull();

    dedup.reset();
    expect(dedup.getLastSequence()).toBe(0);
    expect(dedup.ingest("Alice", "Closing thoughts", 2000)?.seq).toBe(1);
  });
});

describe("bridge protocol helpers", () => {
  it("normalizes and validates 6-character pairing nonces", () => {
    const generated = generateNonce();
    expect(normalizeNonce(generated)).toBe(generated);
    expect(normalizeNonce(" ab 23 cd ")).toBe("AB23CD");
    expect(normalizeNonce("AB12")).toBeNull();
    expect(normalizeNonce("AB12$!")).toBeNull();
    expect(timingSafeEqualString("AB23CD", "AB23CD")).toBe(true);
    expect(timingSafeEqualString("AB23CD", "AB23CE")).toBe(false);
    expect(timingSafeEqualString("AB23CD", "AB23")).toBe(false);
  });

  it("validates bridge and meeting origins strictly", () => {
    expect(normalizeBridgeOrigin("https://canvas.example.com/room/1")).toBe(
      "https://canvas.example.com",
    );
    expect(normalizeBridgeOrigin("http://localhost:3000/board")).toBe("http://localhost:3000");
    expect(normalizeBridgeOrigin("http://127.0.0.1:4173")).toBe("http://127.0.0.1:4173");
    expect(normalizeBridgeOrigin("http://insecure.example.com")).toBeNull();
    expect(normalizeBridgeOrigin(["javascript", "alert(1)"].join(":"))).toBeNull();
    expect(originToMatchPattern("https://canvas.example.com:8443/app")).toBe(
      "https://canvas.example.com/*",
    );

    expect(isMeetingOrigin("https://meet.google.com/abc-defg-hij")).toBe(true);
    expect(isMeetingOrigin("https://teams.microsoft.com/v2/")).toBe(true);
    expect(isMeetingOrigin("https://teams.live.com/meet/123")).toBe(true);
    expect(isMeetingOrigin("https://evil.example.com")).toBe(false);
  });

  it("validates page-to-extension bridge envelopes", () => {
    expect(
      isPageToExtensionMessage({
        source: BRIDGE_SOURCE,
        direction: "page-to-extension",
        version: BRIDGE_PROTOCOL_VERSION,
        type: "HANDSHAKE",
        nonce: "ABC234",
      }),
    ).toBe(true);

    expect(
      isPageToExtensionMessage({
        source: BRIDGE_SOURCE,
        direction: "page-to-extension",
        version: BRIDGE_PROTOCOL_VERSION,
        type: "HANDSHAKE",
        nonce: "bad",
      }),
    ).toBe(false);

    expect(
      isPageToExtensionMessage({
        source: "other-extension",
        direction: "page-to-extension",
        version: BRIDGE_PROTOCOL_VERSION,
        type: "PING",
        nonce: "ABC234",
      }),
    ).toBe(false);
  });
});
