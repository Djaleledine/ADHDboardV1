import { z } from "zod";
import { authErrorResponse, requireSession } from "@/lib/auth/session";
import {
  buildClearPasskeyChallengeCookie,
  verifyPasskeyChallengeCookie,
  verifyRegistrationResponse,
} from "@/lib/auth/webauthn";
import { getDbClient } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const RegisterVerifySchema = z.object({
  id: z.string().trim().min(1).max(1024),
  friendlyName: z.string().trim().min(1).max(80).optional(),
  response: z.object({
    clientDataJSON: z.string().min(1),
    attestationObject: z.string().min(1),
    publicKey: z.string().min(1).optional(),
    transports: z.array(z.string().max(32)).max(8).optional(),
  }),
});

export async function POST(req: Request): Promise<Response> {
  try {
    const session = await requireSession(req);
    const tx = verifyPasskeyChallengeCookie(req.headers.get("cookie"), "register");
    if (!tx || tx.userId !== session.userId) {
      return Response.json(
        { error: "invalid_challenge", message: "Passkey registration challenge is missing or expired" },
        {
          status: 400,
          headers: {
            "Set-Cookie": buildClearPasskeyChallengeCookie(req),
            "Cache-Control": "no-store",
          },
        }
      );
    }

    const rawBody = await req.json().catch(() => null);
    const parsed = RegisterVerifySchema.safeParse(rawBody);
    if (!parsed.success) {
      return Response.json(
        { error: "invalid_input", message: "Malformed Passkey registration payload" },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    let verified;
    try {
      verified = verifyRegistrationResponse({
        credentialId: parsed.data.id,
        clientDataJSON: parsed.data.response.clientDataJSON,
        attestationObject: parsed.data.response.attestationObject,
        publicKey: parsed.data.response.publicKey,
        expectedChallenge: tx.challenge,
        expectedOrigin: tx.origin,
        expectedRpId: tx.rpId,
      });
    } catch (err) {
      return Response.json(
        {
          error: "passkey_verification_failed",
          message: err instanceof Error ? err.message : "Could not verify Passkey registration",
        },
        {
          status: 400,
          headers: {
            "Set-Cookie": buildClearPasskeyChallengeCookie(req),
            "Cache-Control": "no-store",
          },
        }
      );
    }

    const { pool } = getDbClient();
    const publicKeyBuf = Buffer.from(verified.publicKeySpkiBase64Url, "base64url");
    const transports = parsed.data.response.transports ?? [];
    const friendlyName = parsed.data.friendlyName ?? "Passkey";

    const inserted = await pool.query<{ id: string; credential_id: string; friendly_name: string }>(
      `INSERT INTO webauthn_credentials (user_id, credential_id, public_key, counter, transports, friendly_name)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (credential_id) DO NOTHING
       RETURNING id, credential_id, friendly_name`,
      [session.userId, verified.credentialId, publicKeyBuf, verified.signCount, transports, friendlyName]
    );

    const created = inserted.rows[0];
    if (!created) {
      return Response.json(
        { error: "credential_exists", message: "This Passkey is already registered" },
        {
          status: 409,
          headers: {
            "Set-Cookie": buildClearPasskeyChallengeCookie(req),
            "Cache-Control": "no-store",
          },
        }
      );
    }

    return Response.json(
      {
        ok: true,
        credential: {
          id: created.id,
          credentialId: created.credential_id,
          friendlyName: created.friendly_name,
        },
      },
      {
        status: 201,
        headers: {
          "Set-Cookie": buildClearPasskeyChallengeCookie(req),
          "Cache-Control": "no-store",
        },
      }
    );
  } catch (err) {
    return authErrorResponse(err);
  }
}
