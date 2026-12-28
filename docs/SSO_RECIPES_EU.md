# EU Enterprise SSO & SCIM Recipes (VeloCanvas)

Drop-in OIDC and SCIM 2.0 configuration recipes for regulated European organizations deploying VeloCanvas on EU SaaS (`https://app.velocanvas.eu`) or air-gapped self-hosted infrastructure (`https://canvas.your-org.eu`).

> **Security Notes**
> - Always enforce TLS 1.3 (`https://`) on callback URLs.
> - Configure `INTEGRATION_ENCRYPTION_KEY` (32-byte AES-256-GCM key) so OIDC transaction cookies and secrets remain AEAD-sealed.
> - Enable `sso_enforced = true` and `allowed_email_domains` on your organization row in `/settings/enterprise` once IdP testing passes.
> - Verify `id_token` `nonce` and JWKS signature verification remain enabled in production.

---

## 1. Keycloak (Self-Hosted EU / SecNumCloud / On-Prem)

1. In Keycloak Admin Console → **Realm** → **Clients** → **Create client**:
   - Client type: `OpenID Connect`
   - Client ID: `velocanvas-eu`
   - Client authentication: `On` (confidential client)
   - Valid redirect URIs:
     - `https://canvas.your-org.eu/api/auth/oidc/google/callback` (or your custom SSO callback route)
   - Web origins: `https://canvas.your-org.eu`
2. Set environment variables on `apps/web`:
   ```env
   KEYCLOAK_ISSUER_URL=https://sso.your-org.eu/realms/enterprise
   KEYCLOAK_CLIENT_ID=velocanvas-eu
   KEYCLOAK_CLIENT_SECRET=<from-credentials-tab>
   KEYCLOAK_JWKS_URI=https://sso.your-org.eu/realms/enterprise/protocol/openid-connect/certs
   ```
3. Optional SCIM / group-to-role mapping:
   - `vc-owners` → `owner`
   - `vc-admins` → `admin`
   - `vc-editors` → `editor`
   - `vc-commenters` → `commenter`
   - Default → `viewer`

---

## 2. Authentik (Open-Source EU Identity Provider)

1. **Applications → Providers → Create → OAuth2/OpenID Provider**:
   - Authorization flow: `default-provider-authorization-implicit-consent`
   - Client type: `Confidential`
   - Redirect URI (Strict): `https://canvas.your-org.eu/api/auth/oidc/<provider>/callback`
   - Signing Key: RS256 / EdDSA self-managed key
   - Scopes: `openid profile email`
2. Environment variables:
   ```env
   AUTHENTIK_ISSUER_URL=https://auth.your-org.eu/application/o/velocanvas/
   AUTHENTIK_CLIENT_ID=<authentik-client-id>
   AUTHENTIK_CLIENT_SECRET=<authentik-client-secret>
   AUTHENTIK_JWKS_URI=https://auth.your-org.eu/application/o/velocanvas/jwks/
   ```
3. Enable **Back-Channel Logout** or SCIM 2.0 provisioning pointing to `https://canvas.your-org.eu/api/scim/v2/Users` with a scoped Bearer token generated in `/settings/enterprise`.

---

## 3. Microsoft Entra ID (EU Data Boundary Tenant)

1. **Entra Admin Center → App registrations → New registration**:
   - Name: `VeloCanvas EU`
   - Supported account types: **Accounts in this organizational directory only (Single tenant)**
   - Redirect URI (Web): `https://app.velocanvas.eu/api/auth/oidc/entra/callback`
2. Under **Token configuration**, add optional claims: `email`, `name`, `tid`.
3. Under **Authentication**, ensure **ID tokens** are issued and restrict to your tenant ID.
4. Environment variables:
   ```env
   ENTRA_TENANT_ID=<your-azure-tenant-uuid>
   ENTRA_CLIENT_ID=<application-client-id>
   ENTRA_CLIENT_SECRET=<client-secret-value>
   ```
   VeloCanvas strictly verifies the `tid` claim against `ENTRA_TENANT_ID` and checks Microsoft's tenant JWKS (`https://login.microsoftonline.com/<tenant>/discovery/v2.0/keys`).
5. **SCIM 2.0 Provisioning**:
   - In **Enterprise Applications → Provisioning**, set Tenant URL to `https://app.velocanvas.eu/api/scim/v2` and Secret Token to a VeloCanvas SCIM token from `/settings/enterprise`.
   - Deprovisioning a user immediately sets `users.disabled_at`, revokes active `sessions`, and publishes a `revoke_user` event to `sync-server` to drop live WebSocket connections.

---

## 4. Okta (EU Cell — `*.okta-emea.com`)

1. **Applications → Create App Integration → OIDC - OpenID Connect → Web Application**:
   - Sign-in redirect URI: `https://app.velocanvas.eu/api/auth/oidc/<provider>/callback`
   - Sign-out redirect URI: `https://app.velocanvas.eu/login`
   - Assignments: Limit to selected security groups
2. Environment variables:
   ```env
   OKTA_ISSUER_URL=https://your-org.okta-emea.com/oauth2/default
   OKTA_CLIENT_ID=<okta-client-id>
   OKTA_CLIENT_SECRET=<okta-client-secret>
   OKTA_JWKS_URI=https://your-org.okta-emea.com/oauth2/default/v1/keys
   ```
3. Configure Okta SCIM 2.0 (`active = false` triggers immediate session + WS revocation in VeloCanvas).

---

## Local Air-Gapped AI Companion (Optional)

For banking, defense, and EU public-sector deployments running zero cloud LLMs:

```bash
docker compose --profile local-ai up -d
```

This starts:
- `ollama` bound to `127.0.0.1:11434` (local model inference inside `velocanvas_net`)
- `faster-whisper` bound to `127.0.0.1:8000` (local CPU speech-to-text, `int8`)

Configure `OLLAMA_BASE_URL=http://ollama:11434` and `organizations.eu_ai_only = true`.
