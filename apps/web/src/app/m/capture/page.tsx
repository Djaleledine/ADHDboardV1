"use client";

import React, { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { MobileAppShell } from "../../../components/mobile/MobileAppShell";
import {
  MobileCaptureStudio,
  type CaptureMode,
} from "../../../components/mobile/MobileCaptureStudio";

function CapturePageInner() {
  const params = useSearchParams();
  const modeParam = params.get("mode");
  const initialMode: CaptureMode =
    modeParam === "camera" || modeParam === "note" || modeParam === "voice"
      ? modeParam
      : "voice";
  const shared = params.get("shared") ?? "";
  const roomId = params.get("room") ?? undefined;

  return (
    <MobileAppShell title="Capture" roomId={roomId} desktopHref={roomId ? `/room/${encodeURIComponent(roomId)}` : "/"}>
      <MobileCaptureStudio initialMode={initialMode} initialSharedText={shared} />
    </MobileAppShell>
  );
}

export default function MobileCapturePage() {
  return (
    <Suspense fallback={<div className="vc-mobile-shell p-4 text-xs text-[var(--vc-text-muted)]">Loading capture studio…</div>}>
      <CapturePageInner />
    </Suspense>
  );
}
