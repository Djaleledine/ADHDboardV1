import { noopEnterpriseProvider, type EnterpriseProvider } from "@velocanvas/sync";

interface EnterpriseModuleShape {
  default?: EnterpriseProvider;
  enterpriseProvider?: EnterpriseProvider;
  createEnterpriseProvider?: (config: {
    licenseKey: string;
    licensePublicKeyPem: string;
  }) => EnterpriseProvider;
}

let cachedProvider: EnterpriseProvider | null = null;
let loadPromise: Promise<EnterpriseProvider> | null = null;

function isValidEnterpriseProvider(candidate: unknown): candidate is EnterpriseProvider {
  if (!candidate || typeof candidate !== "object") return false;
  const obj = candidate as Partial<EnterpriseProvider>;
  return (
    typeof obj.isFeatureEnabled === "function" &&
    typeof obj.recordAuditEvent === "function" &&
    typeof obj.handleApiRequest === "function"
  );
}

/**
 * Optional runtime loader for the standalone `ee/enterprise` (`@velocanvas/ee`) package.
 * Uses a non-statically-analyzable dynamic import so MIT core builds, typechecks,
 * and runs cleanly with `ee/` physically deleted. ALWAYS falls back to
 * `noopEnterpriseProvider` from `@velocanvas/sync` when disabled or unavailable.
 */
export async function getEnterpriseProvider(): Promise<EnterpriseProvider> {
  if (cachedProvider) {
    return cachedProvider;
  }
  if (loadPromise) {
    return loadPromise;
  }

  loadPromise = (async (): Promise<EnterpriseProvider> => {
    if (process.env.EE_ENABLED !== "true") {
      cachedProvider = noopEnterpriseProvider;
      return cachedProvider;
    }

    const moduleSpecifier = process.env.EE_MODULE_PATH?.trim() || "@velocanvas/ee";
    try {
      const mod = (await import(/* webpackIgnore: true */ moduleSpecifier)) as EnterpriseModuleShape;

      if (isValidEnterpriseProvider(mod.enterpriseProvider)) {
        cachedProvider = mod.enterpriseProvider;
        return cachedProvider;
      }

      if (isValidEnterpriseProvider(mod.default)) {
        cachedProvider = mod.default;
        return cachedProvider;
      }

      if (typeof mod.createEnterpriseProvider === "function") {
        const licenseKey = (process.env.EE_LICENSE_KEY ?? "").trim();
        const licensePublicKeyPem = (process.env.EE_LICENSE_PUBLIC_KEY ?? "")
          .replace(/\\n/g, "\n")
          .trim();
        if (licenseKey && licensePublicKeyPem) {
          const created = mod.createEnterpriseProvider({
            licenseKey,
            licensePublicKeyPem,
          });
          if (isValidEnterpriseProvider(created)) {
            cachedProvider = created;
            return cachedProvider;
          }
        }
      }
    } catch {
      // Optional enterprise package not installed; safely fall back to MIT core no-op provider.
    }

    cachedProvider = noopEnterpriseProvider;
    return cachedProvider;
  })();

  try {
    return await loadPromise;
  } finally {
    loadPromise = null;
  }
}

/**
 * Convenience helper for SCIM 2.0 route handlers delegating cleanly to the
 * active `EnterpriseProvider` (`501 Enterprise License Required` in MIT core).
 */
export async function handleScimRequest(
  req: Request,
  resource: "Users" | "Groups",
  subPath: string[] = []
): Promise<Response> {
  const provider = await getEnterpriseProvider();
  return provider.handleApiRequest(req, ["scim", "v2", resource, ...subPath]);
}

/**
 * Clears the cached enterprise provider instance (used by tests).
 */
export function resetEnterpriseProviderCache(): void {
  cachedProvider = null;
  loadPromise = null;
}
