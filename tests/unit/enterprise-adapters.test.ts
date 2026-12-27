import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { beforeAll, describe, expect, it, vi } from "vitest";
import {
  assertSafeExternalUrl,
  isPrivateOrReservedIp,
  SsrfBlockedError,
} from "../../apps/web/src/lib/security/ssrf";
import {
  signWebhookPayload,
  WEBHOOK_SIGNATURE_HEADER,
  WebhookDispatcher,
  verifyWebhookSignature,
} from "../../apps/web/src/lib/security/webhooks";
import {
  buildSlackUnfurlAttachment,
  verifySlackRequest,
} from "../../apps/web/src/lib/integrations/slack";
import {
  getEnterpriseProvider,
  resetEnterpriseProviderCache,
} from "../../apps/web/src/lib/auth/enterprise";

const eeSrcDir = path.resolve(__dirname, "../../ee/enterprise/src");
const eeDistDir = path.resolve(__dirname, "../../ee/enterprise/dist");
const hasEeDir = fs.existsSync(path.join(eeSrcDir, "index.ts"));

function resolveEeModuleUrl(name: string): string {
  const distCandidate = path.join(eeDistDir, `${name}.js`);
  const srcCandidate = path.join(eeSrcDir, `${name}.ts`);
  return pathToFileURL(fs.existsSync(distCandidate) ? distCandidate : srcCandidate).href;
}

describe("SSRF Guard (assertSafeExternalUrl)", () => {
  const publicDns = async () => [{ address: "93.184.216.34", family: 4 }];
  const rebindingDns = async () => [{ address: "169.254.169.254", family: 4 }];

  it("classifies private, loopback, link-local, metadata, and IPv6 reserved addresses", () => {
    expect(isPrivateOrReservedIp("169.254.169.254")).toBe(true);
    expect(isPrivateOrReservedIp("127.0.0.1")).toBe(true);
    expect(isPrivateOrReservedIp("10.0.0.5")).toBe(true);
    expect(isPrivateOrReservedIp("172.16.4.2")).toBe(true);
    expect(isPrivateOrReservedIp("192.168.1.10")).toBe(true);
    expect(isPrivateOrReservedIp("::1")).toBe(true);
    expect(isPrivateOrReservedIp("::ffff:127.0.0.1")).toBe(true);
    expect(isPrivateOrReservedIp("fe80::1")).toBe(true);
    expect(isPrivateOrReservedIp("93.184.216.34")).toBe(false);
  });

  it("blocks metadata endpoints, IPv6 loopback, RFC1918, non-http schemes, and DNS rebinding", async () => {
    const blockedUrls = [
      "http://169.254.169.254/latest/meta-data/",
      "http://metadata.google.internal/computeMetadata/v1/",
      "http://[::1]/hook",
      "http://127.0.0.1:8080/internal",
      "http://10.1.2.3/webhook",
      "http://192.168.0.10/admin",
      "file:///etc/passwd",
      "https://user:pass@hooks.example.com/hook",
    ];

    for (const url of blockedUrls) {
      await expect(assertSafeExternalUrl(url, { dnsLookup: publicDns })).rejects.toBeInstanceOf(
        SsrfBlockedError
      );
    }

    await expect(
      assertSafeExternalUrl("https://evil-rebind.example/hook", { dnsLookup: rebindingDns })
    ).rejects.toBeInstanceOf(SsrfBlockedError);

    const safe = await assertSafeExternalUrl("https://hooks.example.com/vc", {
      dnsLookup: publicDns,
    });
    expect(safe.hostname).toBe("hooks.example.com");
  });
});

describe("WebhookDispatcher HMAC signing & SSRF defense", () => {
  it("signs payloads with X-VeloCanvas-Signature-256 and verifies replay drift", () => {
    const secret = "whsec_test_12345";
    const nowSec = 1_700_000_000;
    const body = JSON.stringify({ event: "board.updated", id: "b1" });
    const header = signWebhookPayload(secret, nowSec, body);

    expect(header.startsWith(`t=${nowSec},v1=`)).toBe(true);
    expect(verifyWebhookSignature(secret, header, body, { nowSec: nowSec + 10 })).toBe(true);
    // Reject tampered body
    expect(verifyWebhookSignature(secret, header, `${body} `, { nowSec })).toBe(false);
    // Reject >300s replay drift
    expect(verifyWebhookSignature(secret, header, body, { nowSec: nowSec + 301 })).toBe(false);
  });

  it("delivers signed webhook to safe external URL and refuses SSRF target without fetching", async () => {
    const fetchMock = vi.fn(async () => new Response("ok", { status: 200 }));
    const dispatcher = new WebhookDispatcher({
      fetchImpl: fetchMock as unknown as typeof fetch,
      dnsLookup: async () => [{ address: "93.184.216.34", family: 4 }],
      nowSecFn: () => 1_700_000_000,
      maxAttempts: 2,
      baseDelayMs: 0,
    });

    const ssrfRes = await dispatcher.deliverOne(
      {
        id: "wh-bad",
        orgId: "org-1",
        url: "http://169.254.169.254/latest/meta-data",
        secret: "sec",
        events: ["board.updated"],
        active: true,
      },
      "board.updated",
      { boardId: "b1" }
    );
    expect(ssrfRes.delivered).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();

    const okRes = await dispatcher.deliverOne(
      {
        id: "wh-ok",
        orgId: "org-1",
        url: "https://hooks.example.com/velocanvas",
        secret: "whsec_live",
        events: ["board.updated"],
        active: true,
      },
      "board.updated",
      { boardId: "b1" }
    );
    expect(okRes.delivered).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    const headers = init.headers as Record<string, string>;
    expect(
      verifyWebhookSignature("whsec_live", headers[WEBHOOK_SIGNATURE_HEADER]!, String(init.body), {
        nowSec: 1_700_000_000,
      })
    ).toBe(true);
  });
});

describe("Slack 300s replay protection & private-board unfurl guard", () => {
  it("verifies HMAC signature and rejects timestamps older than 300 seconds", () => {
    const secret = "slack-signing-secret";
    const nowSec = 1_700_000_500;
    const rawBody = JSON.stringify({ type: "event_callback" });
    const sig =
      "v0=" +
      crypto
        .createHmac("sha256", secret)
        .update(`v0:${nowSec}:${rawBody}`, "utf8")
        .digest("hex");

    expect(verifySlackRequest(secret, String(nowSec), rawBody, sig, nowSec + 100)).toBe(true);
    expect(verifySlackRequest(secret, String(nowSec), rawBody, sig, nowSec + 301)).toBe(false);
    expect(verifySlackRequest(secret, String(nowSec), rawBody, "v0=deadbeef", nowSec)).toBe(false);
  });

  it("returns generic sign-in stub for private boards without leaking title or card count", () => {
    const attachment = buildSlackUnfurlAttachment({
      boardId: "b-secret",
      boardUrl: "https://app.velocanvas.io/room/b-secret",
      visibility: "private",
      hasMembership: false,
      title: "Q4 M&A Acquisition Target",
      nodeCount: 42,
    });
    const serialized = JSON.stringify(attachment);
    expect(attachment.title).toContain("Private VeloCanvas Board");
    expect(serialized).not.toContain("Q4 M&A Acquisition Target");
    expect(serialized).not.toContain("42");

    const authorized = buildSlackUnfurlAttachment({
      boardId: "b-secret",
      boardUrl: "https://app.velocanvas.io/room/b-secret",
      visibility: "private",
      hasMembership: true,
      title: "Team Roadmap",
      nodeCount: 12,
    });
    expect(authorized.title).toBe("Team Roadmap");
    expect(authorized.text).toContain("12 cards");
  });
});

describe("Open-Core EE Boundary (MIT core fallback)", () => {
  it("falls back to noopEnterpriseProvider when EE_ENABLED is unset", async () => {
    const prev = process.env.EE_ENABLED;
    delete process.env.EE_ENABLED;
    resetEnterpriseProviderCache();
    try {
      const provider = await getEnterpriseProvider();
      expect(provider.isFeatureEnabled("saml")).toBe(false);
      expect(provider.isFeatureEnabled("scim")).toBe(false);
      expect(provider.isFeatureEnabled("audit_siem")).toBe(false);
    } finally {
      if (prev !== undefined) process.env.EE_ENABLED = prev;
      resetEnterpriseProviderCache();
    }
  });
});

interface EeLicenseResult {
  valid: boolean;
  reason?: string;
  expiringSoon: boolean;
  warning?: string;
  features: string[];
}

interface EeLicenseModule {
  signEnterpriseLicense(
    payload: {
      licenseId: string;
      orgId: string;
      orgName: string;
      features: string[];
      maxSeats: number;
      issuedAt: number;
      expiresAt: number;
    },
    privateKeyPem: string
  ): string;
  verifyEnterpriseLicense(
    licenseKey: string,
    publicKeyPem: string,
    nowSec?: number
  ): EeLicenseResult;
  hasLicenseFeature(result: EeLicenseResult, feature: string): boolean;
}

interface EeAuditModule {
  formatCefEvent(event: {
    orgId: string;
    actorEmail?: string | null;
    action: string;
    resourceType: string;
    resourceId?: string | null;
    metadata?: Record<string, unknown>;
    occurredAt?: number;
  }): string;
}

interface EeSamlModule {
  verifySamlResponse(
    xmlOrBase64: string,
    config: {
      spEntityId: string;
      acsUrl: string;
      idpEntityId: string;
      idpSsoUrl: string;
      idpCertificatePem: string;
    },
    nowSec?: number
  ): unknown;
}

// Runtime-constructed URL imports so `core-without-ee` CI job (`rm -rf ee && pnpm test`) passes cleanly
describe.skipIf(!hasEeDir)("Commercial ee/enterprise (Ed25519 License, CEF Audit, SAML XSW)", () => {
  let licenseMod: EeLicenseModule;
  let auditMod: EeAuditModule;
  let samlMod: EeSamlModule;

  beforeAll(async () => {
    const licenseUrl = resolveEeModuleUrl("license");
    const auditUrl = resolveEeModuleUrl("audit");
    const samlUrl = resolveEeModuleUrl("saml");
    licenseMod = (await import(/* @vite-ignore */ licenseUrl)) as EeLicenseModule;
    auditMod = (await import(/* @vite-ignore */ auditUrl)) as EeAuditModule;
    samlMod = (await import(/* @vite-ignore */ samlUrl)) as EeSamlModule;
  });

  it("verifies valid Ed25519 license, flags renewal warning, and rejects tampering/expiry", () => {
    const { publicKey, privateKey } = crypto.generateKeyPairSync("ed25519");
    const pubPem = publicKey.export({ type: "spki", format: "pem" }).toString();
    const privPem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
    const nowSec = Math.floor(Date.now() / 1000);

    const key = licenseMod.signEnterpriseLicense(
      {
        licenseId: "lic-001",
        orgId: "org-acme",
        orgName: "Acme Corp",
        features: ["saml", "scim", "audit_siem"],
        maxSeats: 250,
        issuedAt: nowSec - 60,
        expiresAt: nowSec + 10 * 86_400, // 10 days -> expiringSoon
      },
      privPem
    );

    const res = licenseMod.verifyEnterpriseLicense(key, pubPem, nowSec);
    expect(res.valid).toBe(true);
    expect(res.expiringSoon).toBe(true);
    expect(res.warning).toContain("expires in");
    expect(licenseMod.hasLicenseFeature(res, "saml")).toBe(true);

    // Tampered payload rejected
    const [prefix, payloadB64, sigB64] = key.split(".");
    const decodedPayload = Buffer.from(payloadB64!, "base64url").toString("utf8");
    const tamperedPayloadB64 = Buffer.from(decodedPayload.replace("250", "999"), "utf8").toString(
      "base64url"
    );
    const tampered = `${prefix}.${tamperedPayloadB64}.${sigB64}`;
    expect(licenseMod.verifyEnterpriseLicense(tampered, pubPem, nowSec).valid).toBe(false);

    // Expired license rejected
    const expired = licenseMod.verifyEnterpriseLicense(key, pubPem, nowSec + 15 * 86_400);
    expect(expired.valid).toBe(false);
    expect(expired.reason).toBe("license_expired");
  });

  it("formats CEF audit logs escaping pipes, backslashes, equals, and newlines", () => {
    const cef = auditMod.formatCefEvent({
      orgId: "org|1",
      actorEmail: "alice=evil\n@acme.com",
      action: "saml.login.denied|xsw",
      resourceType: "session",
      resourceId: "id\\42",
      metadata: { note: "a=b\nc" },
      occurredAt: 1_700_000_000_000,
    });
    expect(cef.startsWith("CEF:0|VeloCanvas|Enterprise|1.0|")).toBe(true);
    expect(cef).toContain("saml.login.denied\\|xsw");
    expect(cef).toContain("alice\\=evil\\n@acme.com");
    expect(cef).toContain("cs3=id\\\\42");
    expect(cef).not.toMatch(/[\r\n]/);
  });

  it("rejects SAML XML Signature Wrapping (2 Assertions), unsigned Responses, and XXE", () => {
    const cfg = {
      spEntityId: "https://app.velocanvas.io/saml",
      acsUrl: "https://app.velocanvas.io/api/ee/saml/acs",
      idpEntityId: "https://idp.example.com",
      idpSsoUrl: "https://idp.example.com/sso",
      idpCertificatePem: "-----BEGIN CERTIFICATE-----\nAAAA\n-----END CERTIFICATE-----",
    };

    const twoAssertionsXml = `
      <samlp:Response xmlns:samlp="urn:oasis:names:tc:SAML:2.0:protocol" xmlns:saml="urn:oasis:names:tc:SAML:2.0:assertion" ID="_resp1">
        <saml:Assertion ID="_a1"><saml:Issuer>https://idp.example.com</saml:Issuer></saml:Assertion>
        <saml:Assertion ID="_a2"><saml:Issuer>https://evil.example</saml:Issuer></saml:Assertion>
      </samlp:Response>
    `;
    expect(() => samlMod.verifySamlResponse(twoAssertionsXml, cfg)).toThrow(
      /Assertions \(XSW guard\)/
    );

    const unsignedXml = `
      <samlp:Response xmlns:samlp="urn:oasis:names:tc:SAML:2.0:protocol" xmlns:saml="urn:oasis:names:tc:SAML:2.0:assertion" ID="_resp1">
        <saml:Assertion ID="_a1"><saml:Issuer>https://idp.example.com</saml:Issuer></saml:Assertion>
      </samlp:Response>
    `;
    expect(() => samlMod.verifySamlResponse(unsignedXml, cfg)).toThrow(/not signed/);

    const xxeXml = `<!DOCTYPE foo [ <!ENTITY xxe SYSTEM "file:///etc/passwd"> ]><samlp:Response/>`;
    expect(() => samlMod.verifySamlResponse(xxeXml, cfg)).toThrow(/DOCTYPE and ENTITY/);
  });
});
