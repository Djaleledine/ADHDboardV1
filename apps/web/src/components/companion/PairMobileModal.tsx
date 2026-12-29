"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Check, Copy, RefreshCw, ShieldCheck, Smartphone, Wifi, X } from "lucide-react";

export interface PairMobileModalProps {
  open: boolean;
  boardId?: string;
  roomId?: string;
  onClose: () => void;
}

type PairingMode = "secure" | "direct";

interface PairingPayload {
  mode: PairingMode;
  pairCode: string;
  pairUrl: string;
  expiresAt: string | null;
  roomId?: string;
}

interface QrBlockGroup {
  count: number;
  dataBytes: number;
}

interface QrVersionSpec {
  version: number;
  size: number;
  totalDataBytes: number;
  ecBytesPerBlock: number;
  blocks: readonly QrBlockGroup[];
  alignment: readonly number[];
  countBits: 8 | 16;
}

/**
 * Pure-TS GF(256) / Reed-Solomon QR Code generator (Byte mode, ECC Level L, Versions 1..10)
 * handling up to 271 bytes with multi-block interleaving and BCH version info (V7..V10).
 * Zero npm dependencies so PC -> Mobile PWA pairing always renders a real, scannable SVG.
 */
const QR_VERSION_CAPACITY: ReadonlyArray<QrVersionSpec> = [
  { version: 1, size: 21, totalDataBytes: 19, ecBytesPerBlock: 7, blocks: [{ count: 1, dataBytes: 19 }], alignment: [], countBits: 8 },
  { version: 2, size: 25, totalDataBytes: 34, ecBytesPerBlock: 10, blocks: [{ count: 1, dataBytes: 34 }], alignment: [6, 18], countBits: 8 },
  { version: 3, size: 29, totalDataBytes: 55, ecBytesPerBlock: 15, blocks: [{ count: 1, dataBytes: 55 }], alignment: [6, 22], countBits: 8 },
  { version: 4, size: 33, totalDataBytes: 80, ecBytesPerBlock: 20, blocks: [{ count: 1, dataBytes: 80 }], alignment: [6, 26], countBits: 8 },
  { version: 5, size: 37, totalDataBytes: 108, ecBytesPerBlock: 26, blocks: [{ count: 1, dataBytes: 108 }], alignment: [6, 30], countBits: 8 },
  { version: 6, size: 41, totalDataBytes: 136, ecBytesPerBlock: 18, blocks: [{ count: 2, dataBytes: 68 }], alignment: [6, 34], countBits: 8 },
  { version: 7, size: 45, totalDataBytes: 156, ecBytesPerBlock: 20, blocks: [{ count: 2, dataBytes: 78 }], alignment: [6, 22, 38], countBits: 8 },
  { version: 8, size: 49, totalDataBytes: 194, ecBytesPerBlock: 24, blocks: [{ count: 2, dataBytes: 97 }], alignment: [6, 24, 42], countBits: 8 },
  { version: 9, size: 53, totalDataBytes: 232, ecBytesPerBlock: 30, blocks: [{ count: 2, dataBytes: 116 }], alignment: [6, 26, 46], countBits: 8 },
  {
    version: 10,
    size: 57,
    totalDataBytes: 274,
    ecBytesPerBlock: 18,
    blocks: [
      { count: 2, dataBytes: 68 },
      { count: 2, dataBytes: 69 },
    ],
    alignment: [6, 28, 50],
    countBits: 16,
  },
];

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) {
    GF_EXP[i] = GF_EXP[i - 255] ?? 0;
  }
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[(GF_LOG[a] ?? 0) + (GF_LOG[b] ?? 0)] ?? 0;
}

function rsGeneratorPoly(degree: number): Uint8Array {
  let poly = new Uint8Array([1]);
  for (let i = 0; i < degree; i++) {
    const next = new Uint8Array(poly.length + 1);
    const factor = GF_EXP[i] ?? 1;
    for (let j = 0; j < poly.length; j++) {
      const coeff = poly[j] ?? 0;
      next[j] = (next[j] ?? 0) ^ coeff;
      next[j + 1] = (next[j + 1] ?? 0) ^ gfMul(coeff, factor);
    }
    poly = next;
  }
  return poly;
}

function rsComputeEcc(data: Uint8Array, ecCount: number): Uint8Array {
  const gen = rsGeneratorPoly(ecCount);
  const res = new Uint8Array(ecCount);
  for (let i = 0; i < data.length; i++) {
    const factor = (data[i] ?? 0) ^ (res[0] ?? 0);
    for (let j = 0; j < ecCount - 1; j++) {
      res[j] = res[j + 1] ?? 0;
    }
    res[ecCount - 1] = 0;
    for (let j = 0; j < ecCount; j++) {
      res[j] = (res[j] ?? 0) ^ gfMul(gen[j + 1] ?? 0, factor);
    }
  }
  return res;
}

function computeVersionInfoBits(version: number): number {
  let d = version << 12;
  for (let i = 17; i >= 12; i--) {
    if ((d >> i) & 1) {
      d ^= 0x1f25 << (i - 12);
    }
  }
  return (version << 12) | d;
}

export function encodeQrMatrix(text: string): boolean[][] | null {
  const bytes = new TextEncoder().encode(text);
  const spec = QR_VERSION_CAPACITY.find((s) => {
    const headerBytes = s.countBits === 16 ? 3 : 2;
    return bytes.length + headerBytes <= s.totalDataBytes;
  });
  if (!spec) return null;

  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) {
      bits.push((val >> i) & 1);
    }
  };
  pushBits(0b0100, 4); // Byte mode
  pushBits(bytes.length, spec.countBits);
  for (let i = 0; i < bytes.length; i++) pushBits(bytes[i] ?? 0, 8);
  const maxBits = spec.totalDataBytes * 8;
  for (let i = 0; i < 4 && bits.length < maxBits; i++) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);

  const data = new Uint8Array(spec.totalDataBytes);
  let byteIdx = 0;
  for (let i = 0; i < bits.length && byteIdx < data.length; i += 8) {
    let b = 0;
    for (let j = 0; j < 8; j++) b = (b << 1) | (bits[i + j] ?? 0);
    data[byteIdx++] = b;
  }
  let padToggle = true;
  while (byteIdx < data.length) {
    data[byteIdx++] = padToggle ? 0xec : 0x11;
    padToggle = !padToggle;
  }

  // Split data into ISO/IEC 18004 blocks and interleave data + ECC codewords
  const dataBlocks: Uint8Array[] = [];
  const eccBlocks: Uint8Array[] = [];
  let offset = 0;
  let maxDataLen = 0;
  for (const group of spec.blocks) {
    for (let b = 0; b < group.count; b++) {
      const slice = data.slice(offset, offset + group.dataBytes);
      offset += group.dataBytes;
      dataBlocks.push(slice);
      eccBlocks.push(rsComputeEcc(slice, spec.ecBytesPerBlock));
      if (slice.length > maxDataLen) maxDataLen = slice.length;
    }
  }

  const codewords: number[] = [];
  for (let i = 0; i < maxDataLen; i++) {
    for (const blk of dataBlocks) {
      if (i < blk.length) codewords.push(blk[i] ?? 0);
    }
  }
  for (let i = 0; i < spec.ecBytesPerBlock; i++) {
    for (const blk of eccBlocks) {
      codewords.push(blk[i] ?? 0);
    }
  }

  const size = spec.size;
  const grid: Array<Array<boolean | null>> = Array.from({ length: size }, () =>
    Array.from({ length: size }, () => null)
  );
  const setMod = (r: number, c: number, val: boolean) => {
    const row = grid[r];
    if (row && c >= 0 && c < size) row[c] = val;
  };
  const drawFinder = (r0: number, c0: number) => {
    for (let r = -1; r <= 7; r++) {
      for (let c = -1; c <= 7; c++) {
        const rr = r0 + r;
        const cc = c0 + c;
        if (rr < 0 || cc < 0 || rr >= size || cc >= size) continue;
        const dark =
          r >= 0 &&
          r <= 6 &&
          c >= 0 &&
          c <= 6 &&
          (r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4));
        setMod(rr, cc, dark);
      }
    }
  };
  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  // Alignment patterns (skipping the three finder corners)
  if (spec.alignment.length >= 2) {
    const lastIdx = spec.alignment.length - 1;
    for (let ri = 0; ri < spec.alignment.length; ri++) {
      for (let ci = 0; ci < spec.alignment.length; ci++) {
        const isTopLeft = ri === 0 && ci === 0;
        const isTopRight = ri === 0 && ci === lastIdx;
        const isBottomLeft = ri === lastIdx && ci === 0;
        if (isTopLeft || isTopRight || isBottomLeft) continue;
        const centerR = spec.alignment[ri] ?? 0;
        const centerC = spec.alignment[ci] ?? 0;
        for (let r = -2; r <= 2; r++) {
          for (let c = -2; c <= 2; c++) {
            const dark = Math.max(Math.abs(r), Math.abs(c)) !== 1;
            setMod(centerR + r, centerC + c, dark);
          }
        }
      }
    }
  }

  for (let i = 8; i < size - 8; i++) {
    setMod(6, i, i % 2 === 0);
    setMod(i, 6, i % 2 === 0);
  }
  setMod(size - 8, 8, true); // Dark module

  // Reserve format info bits
  for (let i = 0; i < 9; i++) {
    if (grid[8]?.[i] === null) setMod(8, i, false);
    if (grid[i]?.[8] === null) setMod(i, 8, false);
  }
  for (let i = size - 8; i < size; i++) {
    if (grid[8]?.[i] === null) setMod(8, i, false);
    if (grid[i]?.[8] === null) setMod(i, 8, false);
  }

  // Reserve version info bits for Versions 7..10
  if (spec.version >= 7) {
    for (let i = 0; i < 18; i++) {
      const a = Math.floor(i / 3);
      const b = size - 11 + (i % 3);
      setMod(b, a, false);
      setMod(a, b, false);
    }
  }

  // Place data bits with mask 0 ((r + c) % 2 === 0)
  const stream: number[] = [];
  for (let i = 0; i < codewords.length; i++) {
    const cw = codewords[i] ?? 0;
    for (let b = 7; b >= 0; b--) stream.push((cw >> b) & 1);
  }
  let bitPos = 0;
  let upward = true;
  for (let col = size - 1; col > 0; col -= 2) {
    if (col === 6) col -= 1;
    for (let step = 0; step < size; step++) {
      const row = upward ? size - 1 - step : step;
      for (let dx = 0; dx < 2; dx++) {
        const cc = col - dx;
        if (grid[row]?.[cc] !== null) continue;
        const rawBit = (stream[bitPos++] ?? 0) === 1;
        const masked = (row + cc) % 2 === 0 ? !rawBit : rawBit;
        setMod(row, cc, masked);
      }
    }
    upward = !upward;
  }

  // Format info for ECC Level L (01) + Mask 0 (000) -> 0x77c4 (15 bits MSB first)
  const formatBits = 0x77c4;
  for (let i = 0; i < 15; i++) {
    const bit = ((formatBits >> (14 - i)) & 1) === 1;
    if (i < 6) setMod(i, 8, bit);
    else if (i === 6) setMod(7, 8, bit);
    else if (i === 7) setMod(8, 8, bit);
    else if (i === 8) setMod(8, 7, bit);
    else setMod(8, 14 - i, bit);

    if (i < 8) setMod(8, size - 1 - i, bit);
    else setMod(size - 15 + i, 8, bit);
  }

  // Write BCH(18, 6) version info bits for Versions 7..10
  if (spec.version >= 7) {
    const vInfo = computeVersionInfoBits(spec.version);
    for (let i = 0; i < 18; i++) {
      const bit = ((vInfo >> i) & 1) === 1;
      const a = Math.floor(i / 3);
      const b = size - 11 + (i % 3);
      setMod(b, a, bit);
      setMod(a, b, bit);
    }
  }

  return grid.map((row) => row.map((cell) => Boolean(cell)));
}

function buildDirectPairingPayload(origin: string, roomId: string): PairingPayload {
  const safeRoom = roomId.trim() || "team-workspace";
  return {
    mode: "direct",
    roomId: safeRoom,
    pairCode: safeRoom.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 12).toUpperCase() || "DIRECT",
    pairUrl: `${origin}/m/remote?room=${encodeURIComponent(safeRoom)}&pair=direct`,
    expiresAt: null,
  };
}

export function PairMobileModal({ open, boardId, roomId, onClose }: PairMobileModalProps) {
  const [pairing, setPairing] = useState<PairingPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [copied, setCopied] = useState(false);

  const mintPairing = useCallback(async () => {
    setLoading(true);
    setError(null);
    const origin =
      typeof window !== "undefined" ? window.location.origin : "https://adhdboardv1.vercel.app";
    const fallbackRoom = (roomId || boardId || "team-workspace").trim() || "team-workspace";

    try {
      const targetBoardId = boardId || roomId;
      const hasSessionHint =
        typeof document !== "undefined" && document.cookie.includes("vc_logged_in=1");
      if (!targetBoardId || !hasSessionHint) {
        setPairing(buildDirectPairingPayload(origin, fallbackRoom));
        return;
      }

      const res = await fetch("/api/companion/pair", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ boardId: targetBoardId }),
      });

      if (res.status === 401 || res.status === 403 || res.status === 404 || res.status === 503) {
        // Automatic fallback to Direct Live Room Sync when unauthenticated, sandboxed, or DB unconfigured
        setPairing(buildDirectPairingPayload(origin, fallbackRoom));
        return;
      }

      const data = (await res.json().catch(() => ({}))) as Partial<PairingPayload> & {
        pairingCode?: string;
        qrUrl?: string;
        message?: string;
        code?: string;
      };

      if (!res.ok) {
        setError(data.message || "Could not create mobile pairing code.");
        setPairing(buildDirectPairingPayload(origin, fallbackRoom));
        return;
      }

      const code = data.pairingCode || data.pairCode || data.code || "";
      const pairUrl =
        data.qrUrl || data.pairUrl || `${origin}/m/pair?code=${encodeURIComponent(code)}`;
      const expiresAt = data.expiresAt || new Date(Date.now() + 120_000).toISOString();
      setPairing({
        mode: "secure",
        pairCode: code,
        pairUrl,
        expiresAt,
        roomId: data.roomId || fallbackRoom,
      });
    } catch {
      // Network/offline fallback so local-first room sync remains scannable
      setPairing(buildDirectPairingPayload(origin, fallbackRoom));
    } finally {
      setLoading(false);
    }
  }, [boardId, roomId]);

  useEffect(() => {
    if (!open) return;
    void mintPairing();
  }, [open, mintPairing]);

  useEffect(() => {
    if (!open || !pairing || !pairing.expiresAt) {
      setSecondsLeft(0);
      return;
    }
    const expiresAt = pairing.expiresAt;
    const tick = () => {
      const remaining = Math.max(
        0,
        Math.ceil((new Date(expiresAt).getTime() - Date.now()) / 1000)
      );
      setSecondsLeft(remaining);
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [open, pairing]);

  const qrMatrix = useMemo(
    () => (pairing?.pairUrl ? encodeQrMatrix(pairing.pairUrl) : null),
    [pairing?.pairUrl]
  );

  if (!open) return null;

  async function copyLink() {
    if (!pairing) return;
    await navigator.clipboard?.writeText(pairing.pairUrl).catch(() => undefined);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  }

  return (
    <div
      className="fixed inset-0 z-[var(--vc-z-modal)] flex items-center justify-center p-4"
      style={{ backgroundColor: "color-mix(in srgb, var(--vc-bg) 72%, transparent)", backdropFilter: "blur(4px)" }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="pair-mobile-title"
    >
      <div
        className="w-full max-w-sm rounded-2xl border p-6 shadow-2xl"
        style={{
          backgroundColor: "var(--vc-surface)",
          borderColor: "var(--vc-border-strong)",
          color: "var(--vc-text)",
        }}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <Smartphone className="h-5 w-5" style={{ color: "var(--vc-accent)" }} aria-hidden="true" />
            <h2 id="pair-mobile-title" className="text-lg font-bold">
              Pair Mobile PWA
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 hover:opacity-80"
            style={{ color: "var(--vc-text-muted)" }}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {pairing && !loading && (
          <div className="mt-3">
            <span
              className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold"
              style={{
                backgroundColor: "var(--vc-surface-elevated)",
                borderColor: pairing.mode === "direct" ? "var(--vc-accent)" : "var(--vc-success)",
                color: pairing.mode === "direct" ? "var(--vc-accent)" : "var(--vc-success)",
              }}
            >
              {pairing.mode === "direct" ? (
                <>
                  <Wifi className="h-3 w-3" aria-hidden="true" />
                  Direct Live Room Sync
                </>
              ) : (
                <>
                  <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                  Encrypted Single-Use Pairing
                </>
              )}
            </span>
          </div>
        )}

        <p className="mt-2 text-xs leading-relaxed" style={{ color: "var(--vc-text-muted)" }}>
          {pairing?.mode === "direct"
            ? "Scan with your phone camera to connect directly to this live room as a second-screen Cue HUD & Remote."
            : "Scan with your phone camera to open the installable VeloCanvas Mobile Companion as a second-screen Live Cue HUD & Remote. Single-use link expires in 120 seconds."}
        </p>

        {error && (
          <div
            role="alert"
            className="mt-3 rounded-xl border p-2.5 text-center text-[11px]"
            style={{
              backgroundColor: "var(--vc-surface-elevated)",
              borderColor: "var(--vc-warning)",
              color: "var(--vc-text)",
            }}
          >
            {error} Showing Direct Live Room Sync QR instead.
          </div>
        )}

        <div className="my-5 flex flex-col items-center justify-center">
          {loading ? (
            <div
              className="flex h-52 w-52 items-center justify-center rounded-xl border text-xs"
              style={{
                backgroundColor: "var(--vc-surface-elevated)",
                borderColor: "var(--vc-border)",
                color: "var(--vc-text-muted)",
              }}
            >
              Generating QR code…
            </div>
          ) : qrMatrix ? (
            <div
              className="rounded-xl border p-3 shadow-inner"
              style={{
                backgroundColor: "#ffffff",
                borderColor: "var(--vc-border)",
              }}
            >
              <svg
                width="196"
                height="196"
                viewBox={`0 0 ${qrMatrix.length + 8} ${qrMatrix.length + 8}`}
                role="img"
                aria-label={`QR code for pairing link ${pairing?.pairCode ?? ""}`}
              >
                <rect x="0" y="0" width={qrMatrix.length + 8} height={qrMatrix.length + 8} fill="#ffffff" />
                {qrMatrix.map((row, r) =>
                  row.map((dark, c) =>
                    dark ? (
                      <rect key={`${r}-${c}`} x={c + 4} y={r + 4} width={1} height={1} fill="#0b0f19" />
                    ) : null
                  )
                )}
              </svg>
            </div>
          ) : (
            <div
              className="rounded-xl border px-4 py-6 text-center text-xs"
              style={{
                backgroundColor: "var(--vc-surface-elevated)",
                borderColor: "var(--vc-border)",
                color: "var(--vc-text-muted)",
              }}
            >
              Use manual pairing code below
            </div>
          )}

          {pairing && !loading && (
            <div className="mt-4 w-full space-y-1.5 text-center">
              <p className="break-all font-mono text-sm font-bold tracking-wider">
                {pairing.pairCode || "—"}
              </p>
              <p
                className="text-xs font-medium"
                style={{
                  color:
                    pairing.mode === "direct"
                      ? "var(--vc-text-muted)"
                      : secondsLeft <= 20
                        ? "var(--vc-warning)"
                        : "var(--vc-text-muted)",
                }}
                aria-live="polite"
              >
                {pairing.mode === "direct"
                  ? `Room: ${pairing.roomId ?? "team-workspace"} · No expiry`
                  : secondsLeft > 0
                    ? `Expires in ${secondsLeft}s`
                    : "Pairing code expired"}
              </p>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={copyLink}
            disabled={!pairing}
            className="flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-lg border px-3 text-xs font-medium disabled:opacity-50"
            style={{
              backgroundColor: "var(--vc-surface-elevated)",
              borderColor: "var(--vc-border)",
              color: "var(--vc-text)",
            }}
          >
            {copied ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : <Copy className="h-3.5 w-3.5" aria-hidden="true" />}
            {copied ? "Copied" : "Copy link"}
          </button>
          <button
            type="button"
            onClick={() => void mintPairing()}
            disabled={loading}
            className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold disabled:opacity-60"
            style={{
              backgroundColor: "var(--vc-accent)",
              color: "var(--vc-accent-contrast)",
            }}
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Refresh
          </button>
        </div>
      </div>
    </div>
  );
}
