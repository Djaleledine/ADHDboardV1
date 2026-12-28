const DEFAULT_LATENCY_BUCKETS_MS = [0.5, 1, 2.5, 5, 10, 25, 50, 100, 250, 500, 1000, 5000] as const;

interface HistogramState {
  buckets: readonly number[];
  counts: number[];
  sum: number;
  count: number;
}

function createHistogram(buckets: readonly number[] = DEFAULT_LATENCY_BUCKETS_MS): HistogramState {
  return {
    buckets,
    counts: new Array<number>(buckets.length).fill(0),
    sum: 0,
    count: 0,
  };
}

function observeHistogram(hist: HistogramState, value: number): void {
  if (!Number.isFinite(value) || value < 0) return;
  hist.count += 1;
  hist.sum += value;
  for (let i = 0; i < hist.buckets.length; i += 1) {
    if (value <= hist.buckets[i]!) {
      hist.counts[i] = (hist.counts[i] ?? 0) + 1;
    }
  }
}

function escapeLabelValue(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/"/g, '\\"');
}

function formatHistogram(name: string, help: string, hist: HistogramState): string[] {
  const lines = [`# HELP ${name} ${help}`, `# TYPE ${name} histogram`];
  for (let i = 0; i < hist.buckets.length; i += 1) {
    lines.push(`${name}_bucket{le="${hist.buckets[i]}"} ${hist.counts[i] ?? 0}`);
  }
  lines.push(`${name}_bucket{le="+Inf"} ${hist.count}`);
  lines.push(`${name}_sum ${hist.sum}`);
  lines.push(`${name}_count ${hist.count}`);
  return lines;
}

function formatLabeledCounter(name: string, help: string, labelName: string, map: Map<string, number>): string[] {
  const lines = [`# HELP ${name} ${help}`, `# TYPE ${name} counter`];
  for (const [labelValue, count] of map.entries()) {
    lines.push(`${name}{${labelName}="${escapeLabelValue(labelValue)}"} ${count}`);
  }
  return lines;
}

/**
 * Lightweight zero-overhead Prometheus text exposition collector for velocanvas-sync.
 */
export class SyncMetrics {
  private activeRooms = 0;
  private activeConnections = 0;
  private readonly wsFrameDuration = createHistogram();
  private readonly compactionDuration = createHistogram();
  private readonly redisFanoutLag = createHistogram();
  private readonly authRejections = new Map<string, number>();
  private readonly blobBytes = new Map<string, number>();
  private readonly blobErrors = new Map<string, number>();

  public setActiveRooms(count: number): void {
    this.activeRooms = Math.max(0, count);
  }

  public setActiveConnections(count: number): void {
    this.activeConnections = Math.max(0, count);
  }

  public observeWsFrameDuration(ms: number): void {
    observeHistogram(this.wsFrameDuration, ms);
  }

  public observeCompactionDuration(ms: number): void {
    observeHistogram(this.compactionDuration, ms);
  }

  public observeRedisFanoutLag(ms: number): void {
    observeHistogram(this.redisFanoutLag, ms);
  }

  public incAuthRejection(reason: string): void {
    const key = reason || "unknown";
    this.authRejections.set(key, (this.authRejections.get(key) ?? 0) + 1);
  }

  public incBlobBytes(direction: "upload" | "download", bytes: number): void {
    if (!Number.isFinite(bytes) || bytes <= 0) return;
    this.blobBytes.set(direction, (this.blobBytes.get(direction) ?? 0) + bytes);
  }

  public incBlobError(reason: string): void {
    const key = reason || "unknown";
    this.blobErrors.set(key, (this.blobErrors.get(key) ?? 0) + 1);
  }

  public renderPrometheus(stats?: { activeRooms: number; activeConnections: number }): string {
    if (stats) {
      this.setActiveRooms(stats.activeRooms);
      this.setActiveConnections(stats.activeConnections);
    }

    const lines: string[] = [
      "# HELP velocanvas_active_rooms Current number of active Yjs rooms loaded in memory",
      "# TYPE velocanvas_active_rooms gauge",
      `velocanvas_active_rooms ${this.activeRooms}`,
      "# HELP velocanvas_active_connections Current number of active WebSocket connections",
      "# TYPE velocanvas_active_connections gauge",
      `velocanvas_active_connections ${this.activeConnections}`,
      ...formatHistogram(
        "velocanvas_ws_frame_duration_ms",
        "Duration in milliseconds to handle incoming WebSocket frames",
        this.wsFrameDuration
      ),
      ...formatHistogram(
        "velocanvas_compaction_duration_ms",
        "Duration in milliseconds for PostgreSQL Yjs room compaction",
        this.compactionDuration
      ),
      ...formatHistogram(
        "velocanvas_redis_fanout_lag_ms",
        "Observed lag in milliseconds for Redis Pub/Sub room fanout",
        this.redisFanoutLag
      ),
      ...formatLabeledCounter(
        "velocanvas_auth_rejections_total",
        "Total rejected WebSocket and HTTP authentication attempts",
        "reason",
        this.authRejections
      ),
      ...formatLabeledCounter(
        "velocanvas_blob_bytes_total",
        "Total blob bytes transferred by direction",
        "direction",
        this.blobBytes
      ),
      ...formatLabeledCounter(
        "velocanvas_blob_errors_total",
        "Total blob validation and transfer errors",
        "reason",
        this.blobErrors
      ),
    ];

    return `${lines.join("\n")}\n`;
  }
}

interface OtelSdkLike {
  start(): void | Promise<void>;
  shutdown(): Promise<void>;
}

/**
 * Opt-in OpenTelemetry bootstrap. Does nothing and adds zero overhead when
 * `OTEL_EXPORTER_OTLP_ENDPOINT` is unset.
 */
export async function initTelemetryIfEnabled(): Promise<(() => Promise<void>) | null> {
  const endpoint = process.env.OTEL_EXPORTER_OTLP_ENDPOINT?.trim();
  if (!endpoint) return null;

  try {
    const moduleName = "@opentelemetry/sdk-node";
    const otelModule = (await import(moduleName)) as {
      NodeSDK?: new (config: Record<string, unknown>) => OtelSdkLike;
    };
    if (!otelModule.NodeSDK) {
      console.warn("[velocanvas-sync] @opentelemetry/sdk-node installed without NodeSDK export");
      return null;
    }
    const sdk = new otelModule.NodeSDK({
      serviceName: process.env.OTEL_SERVICE_NAME ?? "velocanvas-sync",
    });
    await sdk.start();
    console.log(`[velocanvas-sync] OpenTelemetry initialized (endpoint: ${endpoint})`);
    return async () => {
      await sdk.shutdown();
    };
  } catch (err) {
    console.warn("[velocanvas-sync] OpenTelemetry optional dependency unavailable:", (err as Error).message);
    return null;
  }
}
