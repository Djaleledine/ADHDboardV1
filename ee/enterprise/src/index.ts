import { SiemAuditLogger, type SiemAuditLoggerOptions } from "./audit.js";
import { hasLicenseFeature, verifyEnterpriseLicense, type LicenseVerificationResult } from "./license.js";
import {
  buildAuthnRequestXml,
  buildSamlMetadataXml,
  SamlValidationError,
  verifySamlResponse,
  type SamlConfig,
  type SamlJitUser,
} from "./saml.js";
import { ScimHandler, type ScimHandlerOptions } from "./scim.js";
import type { AuditEventInput, EnterpriseFeature, EnterpriseProvider } from "./types.js";

export interface EnterpriseProviderConfig {
  licenseKey: string;
  licensePublicKeyPem: string;
  saml?: SamlConfig;
  onSamlAuthenticated?: (user: SamlJitUser, req: Request) => Promise<Response>;
  scim?: ScimHandlerOptions;
  audit?: SiemAuditLoggerOptions;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function featureDisabledResponse(feature: EnterpriseFeature, reason?: string): Response {
  return jsonResponse(
    {
      error: "enterprise_feature_not_licensed",
      feature,
      reason: reason ?? "Feature is not enabled in the current VeloCanvas Enterprise license.",
    },
    402
  );
}

/**
 * Instantiates the commercial VeloCanvas Enterprise provider implementing
 * `EnterpriseProvider` from `@velocanvas/sync`.
 */
export function createEnterpriseProvider(config: EnterpriseProviderConfig): EnterpriseProvider & {
  getLicenseStatus(): LicenseVerificationResult;
} {
  const licenseStatus = verifyEnterpriseLicense(config.licenseKey, config.licensePublicKeyPem);
  const auditLogger = new SiemAuditLogger(config.audit);
  const scimHandler = config.scim ? new ScimHandler(config.scim) : null;

  const isFeatureEnabled = (feature: EnterpriseFeature): boolean =>
    hasLicenseFeature(licenseStatus, feature);

  const recordAuditEvent = async (event: AuditEventInput): Promise<void> => {
    if (!isFeatureEnabled("audit_siem")) return;
    await auditLogger.record(event);
  };

  const handleApiRequest = async (req: Request, slug: string[]): Promise<Response> => {
    const [section, sub, ...rest] = slug;

    if (section === "license") {
      return jsonResponse({
        valid: licenseStatus.valid,
        features: licenseStatus.features,
        expiringSoon: licenseStatus.expiringSoon,
        daysRemaining: licenseStatus.daysRemaining,
        warning: licenseStatus.warning,
        reason: licenseStatus.reason,
      });
    }

    if (section === "saml") {
      if (!isFeatureEnabled("saml")) {
        return featureDisabledResponse("saml", licenseStatus.reason);
      }
      if (!config.saml) {
        return jsonResponse({ error: "saml_not_configured" }, 503);
      }

      if (sub === "metadata" && req.method.toUpperCase() === "GET") {
        return new Response(buildSamlMetadataXml(config.saml), {
          status: 200,
          headers: { "Content-Type": "application/samlmetadata+xml; charset=utf-8" },
        });
      }

      if (sub === "login" && req.method.toUpperCase() === "GET") {
        const authn = buildAuthnRequestXml(config.saml);
        return jsonResponse({ id: authn.id, redirectUrl: authn.redirectUrl });
      }

      if (sub === "acs" && req.method.toUpperCase() === "POST") {
        const contentType = req.headers.get("content-type") ?? "";
        let samlResponse = "";
        if (contentType.includes("application/x-www-form-urlencoded")) {
          const params = new URLSearchParams(await req.text());
          samlResponse = params.get("SAMLResponse") ?? "";
        } else {
          const body = (await req.json()) as { SAMLResponse?: string };
          samlResponse = body.SAMLResponse ?? "";
        }

        try {
          const jitUser = verifySamlResponse(samlResponse, config.saml);
          await recordAuditEvent({
            orgId: licenseStatus.payload?.orgId ?? "unknown",
            actorEmail: jitUser.email,
            action: "saml.login",
            resourceType: "session",
            resourceId: jitUser.externalId,
            ipAddress: req.headers.get("x-forwarded-for"),
            userAgent: req.headers.get("user-agent"),
            metadata: { issuer: jitUser.issuer, role: jitUser.role },
          });
          if (config.onSamlAuthenticated) {
            return config.onSamlAuthenticated(jitUser, req);
          }
          return jsonResponse({ user: jitUser });
        } catch (err) {
          if (err instanceof SamlValidationError) {
            await recordAuditEvent({
              orgId: licenseStatus.payload?.orgId ?? "unknown",
              action: "saml.login.denied",
              resourceType: "session",
              ipAddress: req.headers.get("x-forwarded-for"),
              userAgent: req.headers.get("user-agent"),
              metadata: { code: err.code, message: err.message },
            });
            return jsonResponse({ error: err.code, message: err.message }, 401);
          }
          return jsonResponse({ error: "saml_acs_failed" }, 500);
        }
      }

      return jsonResponse({ error: "saml_route_not_found" }, 404);
    }

    if (section === "scim") {
      if (!isFeatureEnabled("scim")) {
        return featureDisabledResponse("scim", licenseStatus.reason);
      }
      if (!scimHandler) {
        return jsonResponse({ error: "scim_not_configured" }, 503);
      }
      const scimSubPath = sub === "v2" ? rest : [sub, ...rest].filter((s): s is string => Boolean(s));
      return scimHandler.handleRequest(req, scimSubPath);
    }

    if (section === "audit-logs") {
      if (!isFeatureEnabled("audit_siem")) {
        return featureDisabledResponse("audit_siem", licenseStatus.reason);
      }
      return auditLogger.handleRequest(req, sub ? [sub, ...rest] : []);
    }

    return jsonResponse({ error: "enterprise_route_not_found" }, 404);
  };

  return {
    isFeatureEnabled,
    recordAuditEvent,
    handleApiRequest,
    getLicenseStatus: () => licenseStatus,
  };
}

export * from "./types.js";
export * from "./license.js";
export * from "./saml.js";
export * from "./scim.js";
export * from "./audit.js";
