import { randomUUID } from "node:crypto";
import { DOMParser } from "@xmldom/xmldom";
import { SignedXml } from "xml-crypto";
import type { EnterpriseRole } from "./types.js";

const SAML2_ASSERTION_NS = "urn:oasis:names:tc:SAML:2.0:assertion";
const XMLDSIG_NS = "http://www.w3.org/2000/09/xmldsig#";

export interface SamlConfig {
  spEntityId: string;
  acsUrl: string;
  idpEntityId: string;
  idpSsoUrl: string;
  idpCertificatePem: string;
  maxClockSkewSec?: number;
  expectedInResponseTo?: string;
  defaultRole?: EnterpriseRole;
  roleAttributeName?: string;
  groupRoleMap?: Record<string, EnterpriseRole>;
}

export interface SamlJitUser {
  email: string;
  name: string;
  externalId: string;
  groups: string[];
  role: EnterpriseRole;
  attributes: Record<string, string[]>;
  sessionIndex: string | null;
  issuer: string;
  inResponseTo: string | null;
  notOnOrAfter: string;
}

export class SamlValidationError extends Error {
  constructor(
    public readonly code: string,
    message: string
  ) {
    super(message);
    this.name = "SamlValidationError";
  }
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function getElementsByLocalName(
  parent: Document | Element,
  localName: string,
  namespace?: string
): Element[] {
  const result: Element[] = [];
  const all = parent.getElementsByTagName("*");
  for (let i = 0; i < all.length; i += 1) {
    const el = all.item(i);
    if (!el) continue;
    const matchesLocal = el.localName === localName || el.nodeName.endsWith(`:${localName}`);
    if (!matchesLocal) continue;
    if (namespace && el.namespaceURI && el.namespaceURI !== namespace) continue;
    result.push(el);
  }
  return result;
}

function collectIdCounts(doc: Document): Map<string, Element[]> {
  const map = new Map<string, Element[]>();
  const all = doc.getElementsByTagName("*");
  for (let i = 0; i < all.length; i += 1) {
    const el = all.item(i);
    if (!el) continue;
    for (const attrName of ["ID", "Id", "id"]) {
      const value = el.getAttribute(attrName);
      if (value) {
        const list = map.get(value) ?? [];
        list.push(el);
        map.set(value, list);
      }
    }
  }
  return map;
}

function normalizePemCertificate(certPem: string): string {
  const trimmed = certPem.trim();
  if (trimmed.includes("BEGIN CERTIFICATE")) {
    return trimmed;
  }
  const clean = trimmed.replace(/\s+/g, "");
  const lines = clean.match(/.{1,64}/g) ?? [];
  return `-----BEGIN CERTIFICATE-----\n${lines.join("\n")}\n-----END CERTIFICATE-----`;
}

function parseSamlTimestamp(raw: string | null | undefined, label: string): number {
  if (!raw) {
    throw new SamlValidationError("missing_timestamp", `Missing ${label} timestamp`);
  }
  const ms = Date.parse(raw);
  if (!Number.isFinite(ms)) {
    throw new SamlValidationError("invalid_timestamp", `Invalid ${label} timestamp: ${raw}`);
  }
  return Math.floor(ms / 1000);
}

function pickFirst(attrs: Record<string, string[]>, keys: string[]): string | undefined {
  for (const key of keys) {
    const vals = attrs[key];
    if (vals && vals[0] && vals[0].trim()) {
      return vals[0].trim();
    }
  }
  return undefined;
}

function mapSamlRole(
  groups: string[],
  attrs: Record<string, string[]>,
  config: SamlConfig
): EnterpriseRole {
  const validRoles = new Set<EnterpriseRole>([
    "owner",
    "admin",
    "editor",
    "commenter",
    "viewer",
  ]);
  const roleRank: Record<EnterpriseRole, number> = {
    viewer: 1,
    commenter: 2,
    editor: 3,
    admin: 4,
    owner: 5,
  };

  let best: EnterpriseRole | null = null;

  if (config.roleAttributeName) {
    const rawRole = pickFirst(attrs, [config.roleAttributeName])?.toLowerCase();
    if (rawRole && validRoles.has(rawRole as EnterpriseRole)) {
      best = rawRole as EnterpriseRole;
    }
  }

  if (config.groupRoleMap) {
    for (const group of groups) {
      const mapped = config.groupRoleMap[group];
      if (mapped && validRoles.has(mapped)) {
        if (!best || roleRank[mapped] > roleRank[best]) {
          best = mapped;
        }
      }
    }
  }

  return best ?? config.defaultRole ?? "viewer";
}

/**
 * Verifies a base64-encoded or raw XML SAML 2.0 Response with strict XML
 * Signature Wrapping (XSW) defenses, XXE blocking, Audience/InResponseTo
 * validation, bounded clock skew checks, and JIT user mapping.
 */
export function verifySamlResponse(
  samlResponseXmlOrBase64: string,
  config: SamlConfig,
  nowSec: number = Math.floor(Date.now() / 1000)
): SamlJitUser {
  if (!samlResponseXmlOrBase64 || !samlResponseXmlOrBase64.trim()) {
    throw new SamlValidationError("empty_response", "SAML response is empty");
  }

  const trimmed = samlResponseXmlOrBase64.trim();
  const xml = trimmed.startsWith("<")
    ? trimmed
    : Buffer.from(trimmed, "base64").toString("utf8");

  // Defend against XML External Entity (XXE) & billion-laughs DTD attacks.
  if (/<!DOCTYPE\b|<!ENTITY\b/i.test(xml)) {
    throw new SamlValidationError("xxe_rejected", "DOCTYPE and ENTITY declarations are forbidden");
  }

  const parseErrors: string[] = [];
  const doc = new DOMParser({
    onError: (level, message) => {
      if (level === "error" || level === "fatalError") {
        parseErrors.push(String(message));
      }
    },
  }).parseFromString(xml, "text/xml");

  if (parseErrors.length > 0) {
    throw new SamlValidationError("malformed_xml", `Malformed SAML XML: ${parseErrors[0]}`);
  }

  const responseEl = doc.documentElement;
  if (!responseEl || (responseEl.localName !== "Response" && !responseEl.nodeName.endsWith(":Response"))) {
    throw new SamlValidationError("invalid_root", "Root element must be SAML Response");
  }

  // XSW Guard 1: Enforce strictly one Assertion element across the entire document.
  const assertions = getElementsByLocalName(doc, "Assertion", SAML2_ASSERTION_NS);
  if (assertions.length === 0) {
    throw new SamlValidationError("missing_assertion", "SAML Response contains no Assertion");
  }
  if (assertions.length > 1) {
    throw new SamlValidationError(
      "xsw_multiple_assertions",
      `Rejected SAML Response with ${assertions.length} Assertions (XSW guard)`
    );
  }
  const assertion = assertions[0]!;

  // XSW Guard 2: Reject EncryptedAssertion ambiguity or missing IDs.
  const encryptedAssertions = getElementsByLocalName(doc, "EncryptedAssertion", SAML2_ASSERTION_NS);
  if (encryptedAssertions.length > 0) {
    throw new SamlValidationError(
      "unsupported_encrypted_assertion",
      "EncryptedAssertion must be decrypted before signature validation"
    );
  }

  // XSW Guard 3: Ensure XML ID attributes are globally unique across the document.
  const idCounts = collectIdCounts(doc);
  for (const [id, elements] of idCounts.entries()) {
    if (elements.length > 1) {
      throw new SamlValidationError(
        "xsw_duplicate_id",
        `Duplicate XML ID "${id}" detected (XSW guard)`
      );
    }
  }

  // XSW Guard 4: Require exactly one Signature element covering either the Response or the sole Assertion.
  const signatures = getElementsByLocalName(doc, "Signature", XMLDSIG_NS);
  if (signatures.length === 0) {
    throw new SamlValidationError("unsigned_response", "SAML Response is not signed");
  }
  if (signatures.length > 1) {
    throw new SamlValidationError(
      "xsw_multiple_signatures",
      `Rejected SAML Response with ${signatures.length} Signatures (XSW guard)`
    );
  }
  const signatureEl = signatures[0]!;

  const references = getElementsByLocalName(signatureEl, "Reference", XMLDSIG_NS);
  if (references.length !== 1) {
    throw new SamlValidationError(
      "xsw_invalid_references",
      "Signature must contain exactly one Reference element"
    );
  }
  const refUri = references[0]!.getAttribute("URI");
  if (!refUri || !refUri.startsWith("#")) {
    throw new SamlValidationError(
      "xsw_missing_ref_uri",
      "Signature Reference URI must point to a local ID fragment"
    );
  }
  const signedId = refUri.slice(1);
  const responseId = responseEl.getAttribute("ID");
  const assertionId = assertion.getAttribute("ID");

  const sigParent = signatureEl.parentNode;
  const signsAssertion = Boolean(assertionId && signedId === assertionId && sigParent === assertion);
  const signsResponse = Boolean(
    responseId &&
      signedId === responseId &&
      sigParent === responseEl &&
      assertion.parentNode === responseEl
  );

  if (!signsAssertion && !signsResponse) {
    throw new SamlValidationError(
      "xsw_reference_mismatch",
      "Signature Reference does not directly cover the active Response or sole Assertion"
    );
  }

  // Cryptographic XMLDSig verification against IdP X.509 certificate.
  const sigVerifier = new SignedXml({
    publicCert: normalizePemCertificate(config.idpCertificatePem),
  });
  sigVerifier.loadSignature(signatureEl);
  let validSig = false;
  try {
    validSig = sigVerifier.checkSignature(xml);
  } catch (err) {
    throw new SamlValidationError(
      "invalid_signature",
      `XML signature verification failed: ${err instanceof Error ? err.message : String(err)}`
    );
  }
  if (!validSig) {
    throw new SamlValidationError("invalid_signature", "XML signature verification returned false");
  }

  // Validate Issuer
  const issuers = getElementsByLocalName(assertion, "Issuer", SAML2_ASSERTION_NS);
  const issuer = issuers[0]?.textContent?.trim() ?? "";
  if (!issuer || issuer !== config.idpEntityId) {
    throw new SamlValidationError(
      "issuer_mismatch",
      `Unexpected SAML Issuer "${issuer}" (expected "${config.idpEntityId}")`
    );
  }

  // Validate InResponseTo (on SubjectConfirmationData or Response)
  const subjectConfirmations = getElementsByLocalName(
    assertion,
    "SubjectConfirmationData",
    SAML2_ASSERTION_NS
  );
  const scData = subjectConfirmations[0];
  const inResponseTo =
    scData?.getAttribute("InResponseTo") || responseEl.getAttribute("InResponseTo") || null;

  if (config.expectedInResponseTo) {
    if (!inResponseTo || inResponseTo !== config.expectedInResponseTo) {
      throw new SamlValidationError(
        "in_response_to_mismatch",
        `InResponseTo mismatch (got "${inResponseTo ?? "none"}")`
      );
    }
  }

  // Validate Conditions timestamps with bounded clock skew
  const maxSkew = config.maxClockSkewSec ?? 60;
  const conditionsList = getElementsByLocalName(assertion, "Conditions", SAML2_ASSERTION_NS);
  if (conditionsList.length !== 1) {
    throw new SamlValidationError("missing_conditions", "Assertion must contain exactly one Conditions element");
  }
  const conditions = conditionsList[0]!;
  const notBeforeAttr = conditions.getAttribute("NotBefore");
  const notOnOrAfterAttr = conditions.getAttribute("NotOnOrAfter");

  if (notBeforeAttr) {
    const notBefore = parseSamlTimestamp(notBeforeAttr, "NotBefore");
    if (nowSec + maxSkew < notBefore) {
      throw new SamlValidationError("assertion_not_yet_valid", "Assertion NotBefore is in the future beyond clock skew");
    }
  }
  const notOnOrAfter = parseSamlTimestamp(notOnOrAfterAttr, "NotOnOrAfter");
  if (nowSec - maxSkew >= notOnOrAfter) {
    throw new SamlValidationError("assertion_expired", "Assertion NotOnOrAfter has expired");
  }

  // Validate SubjectConfirmationData NotOnOrAfter & Recipient if present
  if (scData) {
    const scExpiryAttr = scData.getAttribute("NotOnOrAfter");
    if (scExpiryAttr) {
      const scExpiry = parseSamlTimestamp(scExpiryAttr, "SubjectConfirmationData.NotOnOrAfter");
      if (nowSec - maxSkew >= scExpiry) {
        throw new SamlValidationError(
          "subject_confirmation_expired",
          "SubjectConfirmationData NotOnOrAfter has expired"
        );
      }
    }
    const recipient = scData.getAttribute("Recipient");
    if (recipient && recipient !== config.acsUrl) {
      throw new SamlValidationError(
        "recipient_mismatch",
        `SubjectConfirmationData Recipient "${recipient}" does not match ACS URL`
      );
    }
  }

  // Validate AudienceRestriction strictly includes SP Entity ID
  const audiences = getElementsByLocalName(conditions, "Audience", SAML2_ASSERTION_NS).map(
    (el) => el.textContent?.trim() ?? ""
  );
  if (!audiences.includes(config.spEntityId)) {
    throw new SamlValidationError(
      "audience_mismatch",
      `Assertion Audience does not include "${config.spEntityId}"`
    );
  }

  // Extract Subject NameID
  const nameIds = getElementsByLocalName(assertion, "NameID", SAML2_ASSERTION_NS);
  const nameId = nameIds[0]?.textContent?.trim() ?? "";

  // Extract Attributes
  const attributes: Record<string, string[]> = {};
  const attrElements = getElementsByLocalName(assertion, "Attribute", SAML2_ASSERTION_NS);
  for (const attrEl of attrElements) {
    const attrName = attrEl.getAttribute("Name");
    if (!attrName) continue;
    const values = getElementsByLocalName(attrEl, "AttributeValue", SAML2_ASSERTION_NS)
      .map((v) => v.textContent?.trim() ?? "")
      .filter(Boolean);
    attributes[attrName] = values;
  }

  const email = (
    pickFirst(attributes, [
      "email",
      "mail",
      "http://schemas.xmlsoap.org/ws/2005/05/identity/claims/emailaddress",
      "urn:oid:0.9.2342.19200300.100.1.3",
    ]) ?? nameId
  ).toLowerCase();

  if (!email || !email.includes("@")) {
    throw new SamlValidationError("missing_email", "SAML Assertion did not provide a valid email address");
  }

  const givenName = pickFirst(attributes, [
    "firstName",
    "givenName",
    "http://schemas.xmlsoap.org/ws/2005/05/identity/claims/givenname",
  ]);
  const familyName = pickFirst(attributes, [
    "lastName",
    "sn",
    "surname",
    "http://schemas.xmlsoap.org/ws/2005/05/identity/claims/surname",
  ]);
  const displayName = pickFirst(attributes, [
    "displayName",
    "name",
    "http://schemas.microsoft.com/identity/claims/displayname",
    "http://schemas.xmlsoap.org/ws/2005/05/identity/claims/name",
  ]);
  const name =
    displayName ||
    [givenName, familyName].filter(Boolean).join(" ").trim() ||
    email.split("@")[0] ||
    email;

  const groups =
    attributes["groups"] ??
    attributes["memberOf"] ??
    attributes["http://schemas.microsoft.com/ws/2008/06/identity/claims/groups"] ??
    [];

  const authnStatements = getElementsByLocalName(assertion, "AuthnStatement", SAML2_ASSERTION_NS);
  const sessionIndex = authnStatements[0]?.getAttribute("SessionIndex") ?? null;

  return {
    email,
    name,
    externalId: nameId || email,
    groups,
    role: mapSamlRole(groups, attributes, config),
    attributes,
    sessionIndex,
    issuer,
    inResponseTo,
    notOnOrAfter: notOnOrAfterAttr ?? "",
  };
}

export function buildSamlMetadataXml(config: Pick<SamlConfig, "spEntityId" | "acsUrl">): string {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<md:EntityDescriptor xmlns:md="urn:oasis:names:tc:SAML:2.0:metadata" entityID="${escapeXml(config.spEntityId)}">`,
    '  <md:SPSSODescriptor AuthnRequestsSigned="false" WantAssertionsSigned="true" protocolSupportEnumeration="urn:oasis:names:tc:SAML:2.0:protocol">',
    "    <md:NameIDFormat>urn:oasis:names:tc:SAML:1.1:nameid-format:emailAddress</md:NameIDFormat>",
    `    <md:AssertionConsumerService Binding="urn:oasis:names:tc:SAML:2.0:bindings:HTTP-POST" Location="${escapeXml(config.acsUrl)}" index="1" isDefault="true"/>`,
    "  </md:SPSSODescriptor>",
    "</md:EntityDescriptor>",
  ].join("\n");
}

export function buildAuthnRequestXml(config: Pick<SamlConfig, "spEntityId" | "acsUrl" | "idpSsoUrl">): {
  id: string;
  xml: string;
  redirectUrl: string;
} {
  const id = `_${randomUUID()}`;
  const issueInstant = new Date().toISOString();
  const xml = [
    `<samlp:AuthnRequest xmlns:samlp="urn:oasis:names:tc:SAML:2.0:protocol"`,
    `  xmlns:saml="urn:oasis:names:tc:SAML:2.0:assertion"`,
    `  ID="${id}"`,
    `  Version="2.0"`,
    `  IssueInstant="${issueInstant}"`,
    `  Destination="${escapeXml(config.idpSsoUrl)}"`,
    `  ProtocolBinding="urn:oasis:names:tc:SAML:2.0:bindings:HTTP-POST"`,
    `  AssertionConsumerServiceURL="${escapeXml(config.acsUrl)}">`,
    `  <saml:Issuer>${escapeXml(config.spEntityId)}</saml:Issuer>`,
    `</samlp:AuthnRequest>`,
  ].join("\n");

  const encoded = Buffer.from(xml, "utf8").toString("base64");
  const url = new URL(config.idpSsoUrl);
  url.searchParams.set("SAMLRequest", encoded);
  return { id, xml, redirectUrl: url.toString() };
}
