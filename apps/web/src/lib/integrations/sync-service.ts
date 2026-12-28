import type { ExternalCardSnapshot, IntegrationProvider } from "@velocanvas/sync";

export const INTEGRATION_ORIGINS: Readonly<Record<IntegrationProvider, string>> = {
  jira: "integration:jira",
  linear: "integration:linear",
  github: "integration:github",
  slack: "integration:slack",
};

/**
 * Returns true when a mutation origin came from an inbound external integration,
 * suppressing outbound echo writes back to that provider.
 */
export function isEchoOrigin(origin: unknown, provider?: IntegrationProvider): boolean {
  if (typeof origin !== "string") return false;
  if (provider) {
    return origin === INTEGRATION_ORIGINS[provider];
  }
  return origin.startsWith("integration:");
}

export interface InboundSyncDeps {
  getLastWatermarkMs: (provider: IntegrationProvider, externalId: string) => Promise<number | null>;
  applyBoardPatch: (
    snapshot: ExternalCardSnapshot,
    origin: string
  ) => Promise<void>;
  updateWatermark: (
    provider: IntegrationProvider,
    externalId: string,
    updatedAtMs: number
  ) => Promise<void>;
}

/**
 * Applies an inbound external card event using watermark monotonicity and
 * `origin: "integration:<provider>"` echo-loop suppression.
 */
export async function syncInboundEvent(
  provider: IntegrationProvider,
  snapshot: ExternalCardSnapshot,
  deps: InboundSyncDeps,
  currentOrigin?: unknown
): Promise<{ applied: boolean; echoSuppressed: boolean; staleIgnored: boolean }> {
  if (isEchoOrigin(currentOrigin, provider)) {
    return { applied: false, echoSuppressed: true, staleIgnored: false };
  }

  const lastWatermark = await deps.getLastWatermarkMs(provider, snapshot.externalId);
  if (lastWatermark !== null && snapshot.externalUpdatedAt <= lastWatermark) {
    return { applied: false, echoSuppressed: false, staleIgnored: true };
  }

  const origin = INTEGRATION_ORIGINS[provider];
  await deps.applyBoardPatch(snapshot, origin);
  await deps.updateWatermark(provider, snapshot.externalId, snapshot.externalUpdatedAt);

  return { applied: true, echoSuppressed: false, staleIgnored: false };
}
