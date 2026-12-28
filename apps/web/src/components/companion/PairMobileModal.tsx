"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Check, Copy, RefreshCw, Smartphone, X } from "lucide-react";

export interface PairMobileModalProps {
  open: boolean;
  boardId?: string;
  onClose: () => void;
}

interface PairingPayload {
  pairCode: string;
  pairUrl: string;
  expiresAt: string;
}

/**
 * Pure-TS GF(256) / Reed-Solomon QR Code generator (Byte mode, ECC Level L, Versions 1..4)
 * so PC -> Mobile PWA pairing renders a real, camera-scannable SVG with zero npm dependencies.
 */
const QR_VERSION_CAPACITY: ReadonlyArray<{
  version: number;
  size: number;
  totalDataBytes: number;
  ecBytesPerBlock: number;
  alignment: number[];
}> = [
  { version: 1, size: 21, totalDataBytes: 19, ecBytesPerBlock: 7, alignment: [] },
  { version: 2, size: 25, totalDataBytes: 34, ecBytesPerBlock: 10, alignment: [6, 18] },
  { version: 3, size: 29, totalDataBytes: 55, ecBytesPerBlock: 15, alignment: [6, 22] },
  { version: 4, size: 33, totalDataBytes: 80, ecBytesPerBlock: 20, alignment: [6, 26] },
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

function encodeQrMatrix(text: string): boolean[][] | null {
  const bytes = new TextEncoder().encode(text);
  const spec = QR_VERSION_CAPACITY.find((s) => bytes.length + 2 <= s.totalDataBytes);
  if (!spec) return null;

  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) {
      bits.push((val >> i) & 1);
    }
  };
  pushBits(0b0100, 4); // Byte mode
  pushBits(bytes.length, 8);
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

  const ecc = rsComputeEcc(data, spec.ecBytesPerBlock);
  const codewords = new Uint8Array(data.length + ecc.length);
  codewords.set(data, 0);
  codewords.set(ecc, data.length);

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

  if (spec.alignment.length >= 2) {
    const center = spec.alignment[1] ?? 18;
    for (let r = -2; r <= 2; r++) {
      for (let c = -2; c <= 2; c++) {
        const dark = Math.max(Math.abs(r), Math.abs(c)) !== 1;
        setMod(center + r, center + c, dark);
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

  return grid.map((row) => row.map((cell) => Boolean(cell)));
}

export function PairMobileModal({ open, boardId, onClose }: PairMobileModalProps) {
  const [pairing, setPairing] = useState<PairingPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [copied, setCopied] = useState(false);

  const mintPairing = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/companion/pair", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(boardId ? { boardId } : {}),
      });
      const data = (await res.json().catch(() => ({}))) as Partial<PairingPayload> & {
        pairingCode?: string;
        qrUrl?: string;
        message?: string;
        code?: string;
      };
      if (!res.ok) {
        setError(data.message || "Could not create mobile pairing code.");
        return;
      }
      const code = data.pairingCode || data.pairCode || data.code || "";
      const origin = typeof window !== "undefined" ? window.location.origin : "https://adhdboardv1.vercel.app";
      const pairUrl = data.qrUrl || data.pairUrl || `${origin}/m/pair?code=${encodeURIComponent(code)}`;
      const expiresAt = data.expiresAt || new Date(Date.now() + 120_000).toISOString();
      setPairing({ pairCode: code, pairUrl, expiresAt });
    } catch {
      setError("Network error while creating pairing code.");
    } finally {
      setLoading(false);
    }
  }, [boardId]);

  useEffect(() => {
    if (!open) return;
    void mintPairing();
  }, [open, mintPairing]);

  useEffect(() => {
    if (!open || !pairing) return;
    const tick = () => {
      const remaining = Math.max(
        0,
        Math.ceil((new Date(pairing.expiresAt).getTime() - Date.now()) / 1000)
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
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

        <p className="mt-2 text-xs leading-relaxed" style={{ color: "var(--vc-text-muted)" }}>
          Scan with your phone camera to open the installable VeloCanvas Mobile Companion as a
          second-screen Live Cue HUD &amp; Remote. Single-use link expires in 120 seconds.
        </p>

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
              Generating secure QR…
            </div>
          ) : error ? (
            <div
              role="alert"
              className="w-full rounded-xl border p-4 text-center text-xs"
              style={{
                borderColor: "var(--vc-danger)",
                color: "var(--vc-text)",
              }}
            >
              {error}
            </div>
          ) : qrMatrix ? (
            <div className="rounded-xl bg-white p-3 shadow-inner">
              <svg
                width="184"
                height="184"
                viewBox={`0 0 ${qrMatrix.length + 4} ${qrMatrix.length + 4}`}
                role="img"
                aria-label={`QR code for pairing link ${pairing?.pairCode ?? ""}`}
              >
                <rect x="0" y="0" width={qrMatrix.length + 4} height={qrMatrix.length + 4} fill="#ffffff" />
                {qrMatrix.map((row, r) =>
                  row.map((dark, c) =>
                    dark ? (
                      <rect key={`${r}-${c}`} x={c + 2} y={r + 2} width={1} height={1} fill="#0b0f19" />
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
              }}
            >
              Use manual pairing code below
            </div>
          )}

          {pairing && !loading && (
            <div className="mt-4 w-full space-y-2 text-center">
              <p className="font-mono text-lg font-bold tracking-widest">
                {pairing.pairCode || "—"}
              </p>
              <p
                className="text-xs font-medium"
                style={{
                  color: secondsLeft <= 20 ? "var(--vc-warning)" : "var(--vc-text-muted)",
                }}
                aria-live="polite"
              >
                {secondsLeft > 0 ? `Expires in ${secondsLeft}s` : "Pairing code expired"}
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
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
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
