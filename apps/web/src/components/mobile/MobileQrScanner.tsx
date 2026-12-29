"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Camera, CameraOff, ImageUp, Loader2, X } from "lucide-react";

export type ParsedPairingInput =
  | { kind: "code"; code: string }
  | { kind: "redirect"; href: string }
  | { kind: "empty" };

export function parsePairingInput(raw: string): ParsedPairingInput {
  const trimmed = raw.trim();
  if (!trimmed) return { kind: "empty" };

  const looksLikeUrl =
    trimmed.startsWith("http://") ||
    trimmed.startsWith("https://") ||
    trimmed.startsWith("/");

  if (looksLikeUrl) {
    try {
      const base =
        typeof window !== "undefined" ? window.location.origin : "https://adhdboardv1.vercel.app";
      const parsed = new URL(trimmed, base);
      const code = parsed.searchParams.get("code")?.trim();
      if (parsed.pathname === "/m/pair" && code) {
        return { kind: "code", code };
      }
      if (parsed.pathname === "/m/remote") {
        const room = parsed.searchParams.get("room")?.trim();
        if (room) {
          return { kind: "redirect", href: `${parsed.pathname}${parsed.search}` };
        }
      }
      if (parsed.pathname.startsWith("/m/room/")) {
        return { kind: "redirect", href: `${parsed.pathname}${parsed.search}` };
      }
      if (parsed.pathname.startsWith("/room/")) {
        return { kind: "redirect", href: `/m${parsed.pathname}${parsed.search}` };
      }
      if (code) {
        return { kind: "code", code };
      }
    } catch {
      // Fall through to raw code handling
    }
  }

  return { kind: "code", code: trimmed };
}

interface DetectedBarcode {
  rawValue?: string;
}

interface BarcodeDetectorLike {
  detect: (source: ImageBitmapSource) => Promise<DetectedBarcode[]>;
}

interface BarcodeDetectorConstructor {
  new (options?: { formats?: string[] }): BarcodeDetectorLike;
}

function createQrDetector(): BarcodeDetectorLike | null {
  if (typeof window === "undefined") return null;
  const ctor = (window as unknown as { BarcodeDetector?: BarcodeDetectorConstructor })
    .BarcodeDetector;
  if (typeof ctor !== "function") return null;
  try {
    return new ctor({ formats: ["qr_code"] });
  } catch {
    return null;
  }
}

export interface MobileQrScannerProps {
  onDetected: (rawValue: string) => void;
  onClose?: () => void;
}

export function MobileQrScanner({ onDetected, onClose }: MobileQrScannerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastScanRef = useRef<number>(0);
  const detectedRef = useRef<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [cameraState, setCameraState] = useState<"starting" | "active" | "error">("starting");
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [detectorSupported, setDetectorSupported] = useState<boolean>(true);
  const [snapshotStatus, setSnapshotStatus] = useState<string | null>(null);

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    const stream = streamRef.current;
    if (stream) {
      for (const track of stream.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    const video = videoRef.current;
    if (video) {
      video.srcObject = null;
    }
  }, []);

  const handleClose = useCallback(() => {
    stopCamera();
    onClose?.();
  }, [onClose, stopCamera]);

  useEffect(() => {
    detectedRef.current = false;
    let cancelled = false;
    const detector = createQrDetector();
    setDetectorSupported(Boolean(detector));

    async function start() {
      if (
        typeof navigator === "undefined" ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== "function"
      ) {
        setCameraState("error");
        setCameraError("Camera access is not available in this browser. Paste the code below instead.");
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" } },
          audio: false,
        });
        if (cancelled) {
          for (const track of stream.getTracks()) track.stop();
          return;
        }
        streamRef.current = stream;
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play().catch(() => undefined);
        }
        setCameraState("active");

        if (detector) {
          const tick = (now: number) => {
            if (cancelled || detectedRef.current) return;
            const currentVideo = videoRef.current;
            if (
              currentVideo &&
              currentVideo.readyState >= HTMLMediaElement.HAVE_ENOUGH_DATA &&
              now - lastScanRef.current >= 180
            ) {
              lastScanRef.current = now;
              void detector
                .detect(currentVideo)
                .then((codes) => {
                  const first = codes.find((c) => typeof c.rawValue === "string" && c.rawValue.trim());
                  if (first?.rawValue && !cancelled && !detectedRef.current) {
                    detectedRef.current = true;
                    stopCamera();
                    onDetected(first.rawValue.trim());
                  }
                })
                .catch(() => undefined);
            }
            rafRef.current = window.requestAnimationFrame(tick);
          };
          rafRef.current = window.requestAnimationFrame(tick);
        }
      } catch (err) {
        if (cancelled) return;
        const denied = err instanceof DOMException && err.name === "NotAllowedError";
        setCameraState("error");
        setCameraError(
          denied
            ? "Camera permission denied. Allow camera access or paste the pairing code below."
            : "Could not start the rear camera. Point your native Camera app at the QR code or paste the code below."
        );
      }
    }

    void start();
    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [onDetected, stopCamera]);

  const handleSnapshotUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    const detector = createQrDetector();
    if (!detector) {
      setSnapshotStatus(
        "Automatic QR decoding is unavailable in this browser. Point your native iOS Camera at the PC QR code to open directly, or paste the code below."
      );
      return;
    }

    setSnapshotStatus("Scanning photo for QR code…");
    try {
      const bitmap = await createImageBitmap(file);
      const codes = await detector.detect(bitmap);
      bitmap.close?.();
      const first = codes.find((c) => typeof c.rawValue === "string" && c.rawValue.trim());
      if (first?.rawValue) {
        setSnapshotStatus(null);
        stopCamera();
        onDetected(first.rawValue.trim());
      } else {
        setSnapshotStatus("No QR code found in that photo. Try moving closer or paste the code below.");
      }
    } catch {
      setSnapshotStatus("Could not read that image. Please try another photo or paste the code below.");
    }
  };

  return (
    <div
      className="space-y-3 rounded-[var(--vc-radius-xl)] border p-3"
      style={{
        backgroundColor: "var(--vc-surface-elevated)",
        borderColor: "var(--vc-border)",
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="inline-flex items-center gap-2 text-xs font-semibold">
          <Camera className="h-4 w-4" style={{ color: "var(--vc-accent)" }} aria-hidden="true" />
          <span>Live QR Scanner</span>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close camera scanner"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border hover:opacity-80"
            style={{
              backgroundColor: "var(--vc-surface)",
              borderColor: "var(--vc-border)",
              color: "var(--vc-text-muted)",
            }}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </div>

      <div
        className="relative aspect-[4/3] w-full overflow-hidden rounded-[var(--vc-radius-lg)] border"
        style={{
          backgroundColor: "#000000",
          borderColor: "var(--vc-border-strong)",
        }}
      >
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className="h-full w-full object-cover"
          aria-label="Camera viewfinder for scanning PC pairing QR code"
        />

        {cameraState === "starting" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/70 text-xs text-white">
            <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
            <span>Starting rear camera…</span>
          </div>
        )}

        {cameraState === "error" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/85 p-4 text-center text-xs text-white">
            <CameraOff className="h-6 w-6 opacity-80" aria-hidden="true" />
            <span>{cameraError}</span>
          </div>
        )}

        {cameraState === "active" && (
          <div
            className="pointer-events-none absolute inset-0 flex items-center justify-center"
            aria-hidden="true"
          >
            <div
              className="h-44 w-44 rounded-2xl border-2 shadow-lg"
              style={{ borderColor: "var(--vc-accent)" }}
            />
          </div>
        )}
      </div>

      {!detectorSupported && (
        <p
          className="rounded-[var(--vc-radius-md)] border px-3 py-2 text-[11px] leading-relaxed"
          style={{
            backgroundColor: "var(--vc-surface)",
            borderColor: "var(--vc-warning)",
            color: "var(--vc-text)",
          }}
        >
          Point your native iOS Camera at the PC QR code to open directly, or paste the code below.
        </p>
      )}

      {snapshotStatus && (
        <p
          role="status"
          className="text-[11px]"
          style={{ color: "var(--vc-text-muted)" }}
        >
          {snapshotStatus}
        </p>
      )}

      <div className="flex items-center gap-2">
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={(e) => void handleSnapshotUpload(e)}
          className="sr-only"
          id="vc-qr-snapshot-input"
        />
        <label
          htmlFor="vc-qr-snapshot-input"
          className="inline-flex min-h-[42px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-[var(--vc-radius-md)] border px-3 text-xs font-medium hover:opacity-90"
          style={{
            backgroundColor: "var(--vc-surface)",
            borderColor: "var(--vc-border)",
            color: "var(--vc-text)",
          }}
        >
          <ImageUp className="h-4 w-4" aria-hidden="true" />
          Upload QR Photo
        </label>
      </div>
    </div>
  );
}
