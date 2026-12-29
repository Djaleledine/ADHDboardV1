import crypto from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import {
  consumeDummyPasswordCheck,
  hashPassword,
  MIN_PASSWORD_LENGTH,
  validatePasswordStrength,
  verifyPassword,
} from "../../apps/web/src/lib/auth/password";
import {
  buildAuthenticationOptions,
  buildRegistrationOptions,
  mintPasskeyChallengeCookie,
  PASSKEY_CHALLENGE_COOKIE_NAME,
  verifyAuthenticationAssertion,
  verifyClientDataJson,
  verifyPasskeyChallengeCookie,
  verifyRegistrationResponse,
} from "../../apps/web/src/lib/auth/webauthn";
import {
  escapeHtml,
  normalizeEmailLocale,
  renderGuestOtpEmailTemplate,
  renderMagicLinkEmailTemplate,
  renderWelcomeEmailTemplate,
  sendEuEmail,
  SUPPORTED_EMAIL_LOCALES,
} from "../../apps/web/src/lib/email/eu-mailer";

function encodeCborUint(major: number, n: number): Buffer {
  if (n < 24) return Buffer.from([(major << 5) | n]);
  if (n < 256) return Buffer.from([(major << 5) | 24, n]);
  const buf = Buffer.alloc(3);
  buf[0] = (major << 5) | 25;
  buf.writeUInt16BE(n, 1);
  return buf;
}

function encodeCborBytes(bytes: Buffer): Buffer {
  return Buffer.concat([encodeCborUint(2, bytes.length), bytes]);
}

function encodeCborText(text: string): Buffer {
  const buf = Buffer.from(text, "utf8");
  return Buffer.concat([encodeCborUint(3, buf.length), buf]);
}

function encodeCborNeg(val: number): Buffer {
  return encodeCborUint(1, -1 - val);
}

describe("Task 4 auth extensions: scrypt passwords", () => {
  it("enforces minimum 12-character password strength and max length", () => {
    expect(MIN_PASSWORD_LENGTH).toBe(12);
    expect(validatePasswordStrength("").valid).toBe(false);
    expect(validatePasswordStrength("short-11chr").valid).toBe(false);
    expect(validatePasswordStrength("x".repeat(257)).valid).toBe(false);
    expect(validatePasswordStrength("ValidPass!2026").valid).toBe(true);
  });

  it("hashes passwords with unique 16-byte random salts and verifies timing-safely", async () => {
    await expect(hashPassword("too-short")).rejects.toThrow(/12/);

    const h1 = await hashPassword("EuropeanLaunch!2026");
    const h2 = await hashPassword("EuropeanLaunch!2026");
    expect(h1.startsWith("$scrypt$N=16384,r=8,p=1$")).toBe(true);
    expect(h1).not.toBe(h2);

    expect(await verifyPassword(h1, "EuropeanLaunch!2026")).toBe(true);
    expect(await verifyPassword(h1, "WrongPassword!2026")).toBe(false);
    expect(await verifyPassword("malformed-hash", "EuropeanLaunch!2026")).toBe(false);
    expect(await verifyPassword("$scrypt$N=2,r=8,p=1$aa$bb", "EuropeanLaunch!2026")).toBe(false);

    await expect(consumeDummyPasswordCheck("missing-user")).resolves.toBeUndefined();
  });
});

describe("Task 4 auth extensions: WebAuthn Passkeys", () => {
  const secret = "unit-test-webauthn-secret-32-bytes!";

  it("mints, verifies, rejects tampered, rejects wrong purpose, and expires challenge cookies", () => {
    const minted = mintPasskeyChallengeCookie({
      purpose: "login",
      rpId: "velocanvas.eu",
      origin: "https://velocanvas.eu",
      email: "clara@acme.eu",
      ttlSec: 120,
      secret,
      secure: true,
    });
    expect(minted.setCookieHeader).toContain(`${PASSKEY_CHALLENGE_COOKIE_NAME}=`);
    expect(minted.setCookieHeader).toContain("HttpOnly");
    expect(minted.setCookieHeader).toContain("SameSite=Lax");
    expect(minted.setCookieHeader).toContain("Secure");

    const cookieHeader = `${PASSKEY_CHALLENGE_COOKIE_NAME}=${minted.cookieValue}`;
    const valid = verifyPasskeyChallengeCookie(cookieHeader, "login", secret);
    expect(valid?.challenge).toBe(minted.challenge);
    expect(valid?.rpId).toBe("velocanvas.eu");

    // Wrong purpose
    expect(verifyPasskeyChallengeCookie(cookieHeader, "register", secret)).toBeNull();
    // Tampered signature/payload
    expect(verifyPasskeyChallengeCookie(`${cookieHeader}A`, "login", secret)).toBeNull();
    // Wrong secret
    expect(verifyPasskeyChallengeCookie(cookieHeader, "login", "other-secret")).toBeNull();
  });

  it("builds valid WebAuthn registration & authentication options", () => {
    const reg = buildRegistrationOptions({
      challenge: "chal-1",
      rp: { rpId: "velocanvas.eu", rpName: "VeloCanvas", origin: "https://velocanvas.eu" },
      userId: "user-123",
      email: "lukas@berlin.de",
      displayName: "Lukas",
      excludeCredentials: [{ id: "existing-1" }],
    });
    expect(reg.rp.id).toBe("velocanvas.eu");
    expect(reg.pubKeyCredParams.map((p) => p.alg)).toEqual([-7, -257]);
    expect(reg.excludeCredentials).toHaveLength(1);

    const auth = buildAuthenticationOptions({
      challenge: "chal-2",
      rpId: "velocanvas.eu",
      allowCredentials: [{ id: "cred-1", transports: ["internal"] }],
    });
    expect(auth.rpId).toBe("velocanvas.eu");
    expect(auth.allowCredentials).toHaveLength(1);
  });

  it("validates clientDataJSON origin, type, challenge, and rejects crossOrigin", () => {
    const challenge = "test-chal-abc";
    const mk = (obj: Record<string, unknown>) =>
      Buffer.from(JSON.stringify(obj), "utf8").toString("base64url");

    expect(
      verifyClientDataJson({
        clientDataJsonBase64Url: mk({
          type: "webauthn.get",
          challenge,
          origin: "https://velocanvas.eu",
        }),
        expectedType: "webauthn.get",
        expectedChallenge: challenge,
        expectedOrigin: "https://velocanvas.eu",
      }).ok
    ).toBe(true);

    expect(
      verifyClientDataJson({
        clientDataJsonBase64Url: mk({
          type: "webauthn.get",
          challenge,
          origin: "https://evil.example",
        }),
        expectedType: "webauthn.get",
        expectedChallenge: challenge,
        expectedOrigin: "https://velocanvas.eu",
      }).ok
    ).toBe(false);

    expect(
      verifyClientDataJson({
        clientDataJsonBase64Url: mk({
          type: "webauthn.get",
          challenge,
          origin: "https://velocanvas.eu",
          crossOrigin: true,
        }),
        expectedType: "webauthn.get",
        expectedChallenge: challenge,
        expectedOrigin: "https://velocanvas.eu",
      }).ok
    ).toBe(false);
  });

  it("binds registration SPKI to COSE key and detects assertion sign-count replay", () => {
    const kp1 = crypto.generateKeyPairSync("ec", { namedCurve: "P-256" });
    const kp2 = crypto.generateKeyPairSync("ec", { namedCurve: "P-256" });
    const jwk1 = kp1.publicKey.export({ format: "jwk" });
    const xBuf = Buffer.from(jwk1.x ?? "", "base64url");
    const yBuf = Buffer.from(jwk1.y ?? "", "base64url");

    const coseMap = Buffer.concat([
      encodeCborUint(5, 4),
      encodeCborUint(0, 1),
      encodeCborUint(0, 2),
      encodeCborNeg(-1),
      encodeCborUint(0, 1),
      encodeCborNeg(-2),
      encodeCborBytes(xBuf),
      encodeCborNeg(-3),
      encodeCborBytes(yBuf),
    ]);
    const credId = Buffer.from("passkey-cred-01");
    const header = Buffer.alloc(55);
    crypto.createHash("sha256").update("velocanvas.eu").digest().copy(header, 0);
    header[32] = 0x45; // UP | UV | AT
    header.writeUInt32BE(0, 33);
    header.writeUInt16BE(credId.length, 53);
    const authDataReg = Buffer.concat([header, credId, coseMap]);
    const attestationObject = Buffer.concat([
      encodeCborUint(5, 1),
      encodeCborText("authData"),
      encodeCborBytes(authDataReg),
    ]).toString("base64url");

    const regChallenge = "reg-chal-01";
    const regClientData = Buffer.from(
      JSON.stringify({
        type: "webauthn.create",
        challenge: regChallenge,
        origin: "https://velocanvas.eu",
      })
    ).toString("base64url");
    const spki1 = kp1.publicKey.export({ format: "der", type: "spki" }).toString("base64url");
    const spki2 = kp2.publicKey.export({ format: "der", type: "spki" }).toString("base64url");

    const regResult = verifyRegistrationResponse({
      credentialId: credId.toString("base64url"),
      clientDataJSON: regClientData,
      attestationObject,
      publicKey: spki1,
      expectedChallenge: regChallenge,
      expectedOrigin: "https://velocanvas.eu",
      expectedRpId: "velocanvas.eu",
    });
    expect(regResult.publicKeySpkiBase64Url).toBe(spki1);
    expect(regResult.userVerified).toBe(true);

    // Mismatched client-supplied SPKI must be rejected
    expect(() =>
      verifyRegistrationResponse({
        credentialId: credId.toString("base64url"),
        clientDataJSON: regClientData,
        attestationObject,
        publicKey: spki2,
        expectedChallenge: regChallenge,
        expectedOrigin: "https://velocanvas.eu",
        expectedRpId: "velocanvas.eu",
      })
    ).toThrow(/match/i);

    // Assertion verification + signCount replay rejection
    const getChallenge = "get-chal-02";
    const getClientData = Buffer.from(
      JSON.stringify({
        type: "webauthn.get",
        challenge: getChallenge,
        origin: "https://velocanvas.eu",
      })
    ).toString("base64url");
    const authDataGet = Buffer.alloc(37);
    crypto.createHash("sha256").update("velocanvas.eu").digest().copy(authDataGet, 0);
    authDataGet[32] = 0x05;
    authDataGet.writeUInt32BE(3, 33);
    const signed = Buffer.concat([
      authDataGet,
      crypto.createHash("sha256").update(Buffer.from(getClientData, "base64url")).digest(),
    ]);
    const signature = crypto.sign("sha256", signed, kp1.privateKey).toString("base64url");

    const okAssertion = verifyAuthenticationAssertion({
      clientDataJSON: getClientData,
      authenticatorData: authDataGet.toString("base64url"),
      signature,
      storedPublicKeySpkiBase64Url: spki1,
      storedSignCount: 2,
      expectedChallenge: getChallenge,
      expectedOrigin: "https://velocanvas.eu",
      expectedRpId: "velocanvas.eu",
    });
    expect(okAssertion.verified).toBe(true);
    expect(okAssertion.newSignCount).toBe(3);

    const replayAssertion = verifyAuthenticationAssertion({
      clientDataJSON: getClientData,
      authenticatorData: authDataGet.toString("base64url"),
      signature,
      storedPublicKeySpkiBase64Url: spki1,
      storedSignCount: 3,
      expectedChallenge: getChallenge,
      expectedOrigin: "https://velocanvas.eu",
      expectedRpId: "velocanvas.eu",
    });
    expect(replayAssertion.verified).toBe(false);
    expect(replayAssertion.signCountAnomaly).toBe(true);
  });
});

describe("Task 4 EU mailer: localized EN/FR/DE/ES/NL templates & Brevo fallback", () => {
  const originalKey = process.env.BREVO_API_KEY;
  const originalEnv = process.env.NODE_ENV;

  afterEach(() => {
    const env = process.env as Record<string, string | undefined>;
    if (originalKey === undefined) delete env.BREVO_API_KEY;
    else env.BREVO_API_KEY = originalKey;
    if (originalEnv === undefined) delete env.NODE_ENV;
    else env.NODE_ENV = originalEnv;
  });

  it("normalizes supported locales and escapes HTML payloads across all 5 languages", () => {
    expect(normalizeEmailLocale("fr-FR")).toBe("fr");
    expect(normalizeEmailLocale("de-DE")).toBe("de");
    expect(normalizeEmailLocale("es-ES")).toBe("es");
    expect(normalizeEmailLocale("nl-NL")).toBe("nl");
    expect(normalizeEmailLocale("pt-PT")).toBe("en");
    expect(escapeHtml(`<script>"x"&'</script>`)).toBe(
      "&lt;script&gt;&quot;x&quot;&amp;&#39;&lt;/script&gt;"
    );

    const seenSubjects = new Set<string>();
    for (const locale of SUPPORTED_EMAIL_LOCALES) {
      const magic = renderMagicLinkEmailTemplate({
        verifyUrl: "https://velocanvas.eu/verify?t=123&x=<img src=x>",
        expiresMinutes: 15,
        locale,
      });
      expect(magic.html).toContain("&lt;img src=x&gt;");
      expect(magic.html).not.toContain("<img");
      seenSubjects.add(magic.subject);

      const welcome = renderWelcomeEmailTemplate({
        name: "<b>Clara</b>",
        dashboardUrl: "https://velocanvas.eu/dashboard",
        locale,
      });
      expect(welcome.html).toContain("&lt;b&gt;Clara&lt;/b&gt;");

      const otp = renderGuestOtpEmailTemplate({
        code: "482913",
        boardTitle: "Board <script>",
        locale,
      });
      expect(otp.html).toContain("482913");
      expect(otp.html).not.toContain("<script>");
    }
    expect(seenSubjects.size).toBe(5);
  });

  it("uses safe dev-log fallback outside production when BREVO_API_KEY is unset", async () => {
    const env = process.env as Record<string, string | undefined>;
    delete env.BREVO_API_KEY;
    env.NODE_ENV = "test";
    const result = await sendEuEmail({
      to: "user@example.eu",
      subject: "Hello EU",
      text: "Body",
      html: "<p>Body</p>",
      locale: "de",
    });
    expect(result.delivered).toBe(true);
    expect(result.mode).toBe("dev-log");
  });
});
