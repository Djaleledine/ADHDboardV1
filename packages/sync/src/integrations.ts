/**
 * Shared 2-way ecosystem integration contracts for Milestone 3 adapters
 * (Jira, Linear, GitHub Issues, Slack).
 */

export type IntegrationProvider = "jira" | "linear" | "github" | "slack";

export interface ExternalCardSnapshot {
  provider: IntegrationProvider;
  externalId: string;
  url: string;
  title: string;
  body: string;
  status: string;
  labels: string[];
  assignee?: string;
  externalUpdatedAt: number;
  rawMeta?: Record<string, unknown>;
}

export type IntegrationCardSnapshot = ExternalCardSnapshot;

export interface IntegrationCardPatch {
  title?: string;
  body?: string;
  status?: string;
  labels?: string[];
  assignee?: string;
}

export interface IntegrationCardAdapter {
  readonly provider: IntegrationProvider;
  fetchItem(externalId: string): Promise<ExternalCardSnapshot>;
  pushUpdate(nodeId: string, patch: IntegrationCardPatch): Promise<void>;
  parseUrl(url: string): string | null;
}
