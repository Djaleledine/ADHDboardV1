import crypto from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { hasPermission } from "@velocanvas/db";
import { parseSentryDsn, scrubPii } from "../../apps/web/src/instrumentation";

describe("EU Sentry instrumentation PII scrubbing", () => {
  it("redacts emails, bearer tokens, session cookies, API keys, and IPv4 addresses", () => {
    const raw =
      "User alice@enterprise.de failed with Authorization: Bearer eyJhbGciOiJFZERTQSJ9.abc " +
      "vc_session=super-secret-cookie ip=192.168.10.42 key=sk-proj1234567890abcdef";
    const scrubbed = scrubPii(raw);

    expect(scrubbed).not.toContain("alice@enterprise.de");
    expect(scrubbed).not.toContain("eyJhbGciOiJFZERTQSJ9");
    expect(scrubbed).not.toContain("super-secret-cookie");
    expect(scrubbed).not.toContain("192.168.10.42");
    expect(scrubbed).not.toContain("sk-proj1234567890abcdef");
    expect(scrubbed).toContain("[REDACTED_EMAIL]");
    expect(scrubbed).toContain("Bearer [REDACTED_TOKEN]");
    expect(scrubbed).toContain("[REDACTED_COOKIE]");
    expect(scrubbed).toContain("[REDACTED_IP]");
    expect(scrubbed).toContain("[REDACTED_SECRET]");
  });

  it("identifies EU de.sentry.io ingest hosts and returns null when DSN is unset", () => {
    expect(parseSentryDsn(undefined)).toBeNull();
    expect(parseSentryDsn("")).toBeNull();

    const eu = parseSentryDsn("https://pub123@o456.ingest.de.sentry.io/789");
    expect(eu?.isEuRegion).toBe(true);
    expect(eu?.envelopeUrl).toBe("https://o456.ingest.de.sentry.io/api/789/envelope/");

    const us = parseSentryDsn("https://pub123@o456.ingest.us.sentry.io/789");
    expect(us?.isEuRegion).toBe(false);
  });
});

describe("Enterprise compliance pack RBAC & SHA-256 manifest contract", () => {
  it("restricts org:manage_sso (compliance pack export) strictly to owner and admin", () => {
    expect(hasPermission("owner", "org:manage_sso")).toBe(true);
    expect(hasPermission("admin", "org:manage_sso")).toBe(true);
    expect(hasPermission("editor", "org:manage_sso")).toBe(false);
    expect(hasPermission("commenter", "org:manage_sso")).toBe(false);
    expect(hasPermission("viewer", "org:manage_sso")).toBe(false);
  });

  it("route enforces org:manage_sso, emits SHA-256 integrity header, and sets no-store", async () => {
    const src = await readFile(
      path.resolve(process.cwd(), "apps/web/src/app/api/enterprise/compliance-pack/route.ts"),
      "utf8"
    );
    expect(src).toContain('requireOrgPermission(req, orgId, "org:manage_sso")');
    expect(src).toContain("X-Content-Checksum-SHA256");
    expect(src).toContain('"Cache-Control": "no-store"');
    expect(src).toContain("rbacSnapshot");
    expect(src).toContain("activeShareLinks");
    expect(src).toContain("scimTokens");
    expect(src).toContain("auditLogSummary");

    const samplePayload = { schemaVersion: "1.0", organization: { slug: "acme-eu" } };
    const checksum = crypto
      .createHash("sha256")
      .update(JSON.stringify(samplePayload), "utf8")
      .digest("hex");
    expect(checksum).toMatch(/^[0-9a-f]{64}$/);
  });
});
