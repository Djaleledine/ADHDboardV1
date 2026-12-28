/**
 * Bundled offline MIT-licensed SVG stencil catalog for VeloCanvas architecture boards.
 * Zero external CDN requests, zero runtime scripts, safe inline SVGs.
 */

export type CloudStencilCategory = "edge" | "data" | "compute" | "client" | "compliance";

export interface CloudStencil {
  readonly id: string;
  readonly name: string;
  readonly shortLabel: string;
  readonly category: CloudStencilCategory;
  readonly description: string;
  readonly defaultColor: string;
  readonly defaultWidth: number;
  readonly defaultHeight: number;
  readonly viewBox: string;
  readonly svg: string;
  readonly license: "MIT";
  readonly keywords: readonly string[];
}

export const CLOUD_STENCILS: readonly CloudStencil[] = [
  {
    id: "api-gateway",
    name: "API Gateway",
    shortLabel: "Gateway",
    category: "edge",
    description: "Edge routing, rate limiting, TLS termination, and authentication entry point.",
    defaultColor: "#38bdf8",
    defaultWidth: 180,
    defaultHeight: 112,
    viewBox: "0 0 24 24",
    license: "MIT",
    keywords: ["gateway", "api", "ingress", "edge", "proxy", "router", "tls"],
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2 20 6.5v11L12 22l-8-4.5v-11L12 2Z"/><path d="M12 7v10"/><path d="m8 10 4-3 4 3"/><path d="m8 14 4 3 4-3"/></svg>`,
  },
  {
    id: "postgres",
    name: "PostgreSQL",
    shortLabel: "Postgres",
    category: "data",
    description: "Relational primary database with ACID transactions and versioned migrations.",
    defaultColor: "#60a5fa",
    defaultWidth: 168,
    defaultHeight: 112,
    viewBox: "0 0 24 24",
    license: "MIT",
    keywords: ["postgres", "postgresql", "sql", "database", "db", "rds", "pg"],
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="12" cy="5.5" rx="7.5" ry="3"/><path d="M4.5 5.5v13c0 1.66 3.36 3 7.5 3s7.5-1.34 7.5-3v-13"/><path d="M4.5 12c0 1.66 3.36 3 7.5 3s7.5-1.34 7.5-3"/></svg>`,
  },
  {
    id: "redis",
    name: "Redis",
    shortLabel: "Redis",
    category: "data",
    description: "In-memory cache, distributed rate limiter, and pub/sub sync cluster bus.",
    defaultColor: "#f87171",
    defaultWidth: 160,
    defaultHeight: 104,
    viewBox: "0 0 24 24",
    license: "MIT",
    keywords: ["redis", "cache", "kv", "pubsub", "memory", "valkey"],
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="m12 3 9 4.5-9 4.5-9-4.5L12 3Z"/><path d="m3 12 9 4.5 9-4.5"/><path d="m3 16.5 9 4.5 9-4.5"/></svg>`,
  },
  {
    id: "kafka-queue",
    name: "Kafka / Queue",
    shortLabel: "Queue",
    category: "data",
    description: "Durable event streaming log, message broker, or async job queue.",
    defaultColor: "#fbbf24",
    defaultWidth: 180,
    defaultHeight: 104,
    viewBox: "0 0 24 24",
    license: "MIT",
    keywords: ["kafka", "queue", "broker", "events", "stream", "nats", "rabbitmq"],
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="6" r="2.5"/><circle cx="18" cy="12" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="m8.3 10.9 7.4-3.8"/><path d="M8.5 12h7"/><path d="m8.3 13.1 7.4 3.8"/></svg>`,
  },
  {
    id: "kubernetes",
    name: "Kubernetes",
    shortLabel: "K8s",
    category: "compute",
    description: "Container orchestration cluster, deployments, and autoscaling workloads.",
    defaultColor: "#818cf8",
    defaultWidth: 176,
    defaultHeight: 112,
    viewBox: "0 0 24 24",
    license: "MIT",
    keywords: ["kubernetes", "k8s", "cluster", "pods", "helm", "orchestration"],
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2.5 19.6 6.2l1.9 8.2-5.3 6.6H7.8l-5.3-6.6L4.4 6.2 12 2.5Z"/><circle cx="12" cy="12" r="3"/><path d="M12 6v3"/><path d="M12 15v3"/><path d="m6.8 9 2.6 1.5"/><path d="m14.6 13.5 2.6 1.5"/><path d="m17.2 9-2.6 1.5"/><path d="m9.4 13.5-2.6 1.5"/></svg>`,
  },
  {
    id: "docker",
    name: "Docker",
    shortLabel: "Docker",
    category: "compute",
    description: "Isolated container runtime packaging services and reproducible builds.",
    defaultColor: "#0ea5e9",
    defaultWidth: 168,
    defaultHeight: 104,
    viewBox: "0 0 24 24",
    license: "MIT",
    keywords: ["docker", "container", "image", "compose", "runtime"],
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="10" width="3.5" height="3"/><rect x="8.5" y="10" width="3.5" height="3"/><rect x="13" y="10" width="3.5" height="3"/><rect x="8.5" y="6" width="3.5" height="3"/><rect x="13" y="6" width="3.5" height="3"/><path d="M2.5 13h16.5c.8 0 1.7-.4 2.2-1 .4 3.5-2.1 7-7.7 7-6.1 0-10.3-2.6-11-6Z"/></svg>`,
  },
  {
    id: "worker",
    name: "Worker",
    shortLabel: "Worker",
    category: "compute",
    description: "Background job processor, edge function, or scheduled compute worker.",
    defaultColor: "#34d399",
    defaultWidth: 168,
    defaultHeight: 104,
    viewBox: "0 0 24 24",
    license: "MIT",
    keywords: ["worker", "job", "cron", "serverless", "lambda", "compute", "edge"],
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3.2"/><path d="M12 2.5v2.3"/><path d="M12 19.2v2.3"/><path d="m4.9 4.9 1.6 1.6"/><path d="m17.5 17.5 1.6 1.6"/><path d="M2.5 12h2.3"/><path d="M19.2 12h2.3"/><path d="m4.9 19.1 1.6-1.6"/><path d="m17.5 6.5 1.6-1.6"/></svg>`,
  },
  {
    id: "mobile-pwa",
    name: "Mobile PWA",
    shortLabel: "Mobile PWA",
    category: "client",
    description: "Installable Android/iOS Progressive Web App with offline Rust/WASM cache.",
    defaultColor: "#a78bfa",
    defaultWidth: 160,
    defaultHeight: 112,
    viewBox: "0 0 24 24",
    license: "MIT",
    keywords: ["mobile", "pwa", "ios", "android", "phone", "offline", "companion"],
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M10.5 5.5h3"/><path d="M11 18.5h2"/><path d="m9.5 11.5 2 2 3.5-3.5"/></svg>`,
  },
  {
    id: "browser-client",
    name: "Browser Client",
    shortLabel: "Browser",
    category: "client",
    description: "Desktop web client running the Next.js app shell and WASM canvas engine.",
    defaultColor: "#2dd4bf",
    defaultWidth: 176,
    defaultHeight: 108,
    viewBox: "0 0 24 24",
    license: "MIT",
    keywords: ["browser", "web", "client", "desktop", "spa", "frontend", "ui"],
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="4" width="19" height="16" rx="2"/><path d="M2.5 8.5h19"/><circle cx="5.8" cy="6.25" r="0.6" fill="currentColor"/><circle cx="8.3" cy="6.25" r="0.6" fill="currentColor"/><path d="M7 13h6"/><path d="M7 16h10"/></svg>`,
  },
  {
    id: "eu-sovereign-boundary",
    name: "EU Sovereign Boundary",
    shortLabel: "EU Boundary",
    category: "compliance",
    description: "GDPR/EEA data-residency perimeter enclosing EU-hosted compute and storage.",
    defaultColor: "#3b82f6",
    defaultWidth: 320,
    defaultHeight: 200,
    viewBox: "0 0 24 24",
    license: "MIT",
    keywords: ["eu", "gdpr", "sovereign", "eea", "compliance", "boundary", "region", "fra1"],
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="3.5" width="19" height="17" rx="2.5" stroke-dasharray="3 2.5"/><path d="M12 7.5 16 9.2v3.3c0 2.6-1.7 4.4-4 5.3-2.3-.9-4-2.7-4-5.3V9.2L12 7.5Z"/><path d="m10.4 12.6 1.2 1.2 2.4-2.5"/></svg>`,
  },
];

export function getCloudStencilById(id: string): CloudStencil | undefined {
  return CLOUD_STENCILS.find((stencil) => stencil.id === id);
}

export function searchCloudStencils(query: string): readonly CloudStencil[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return CLOUD_STENCILS;
  return CLOUD_STENCILS.filter(
    (stencil) =>
      stencil.name.toLowerCase().includes(normalized) ||
      stencil.shortLabel.toLowerCase().includes(normalized) ||
      stencil.category.includes(normalized) ||
      stencil.keywords.some((kw) => kw.includes(normalized)),
  );
}

export function cloudStencilToDataUri(stencil: CloudStencil, color = stencil.defaultColor): string {
  const tinted = stencil.svg.replaceAll("currentColor", color);
  return `data:image/svg+xml;utf8,${encodeURIComponent(tinted)}`;
}
