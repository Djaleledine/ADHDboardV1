"use client";

import React, { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { MobileAppShell } from "../../../components/mobile/MobileAppShell";
import { MobileCallTeleprompter } from "../../../components/mobile/MobileCallTeleprompter";

function RemotePageInner() {
  const params = useSearchParams();
  const roomId = params.get("room") ?? undefined;
  const [slideIndex, setSlideIndex] = useState(0);

  return (
    <MobileAppShell
      title="Call Remote"
      roomId={roomId}
      amoled
      hideInstallBanner
      desktopHref={roomId ? `/room/${encodeURIComponent(roomId)}` : "/"}
    >
      <MobileCallTeleprompter
        slideIndex={slideIndex}
        slideCount={9}
        onSlideChange={(delta) => setSlideIndex((prev) => Math.max(0, Math.min(8, prev + delta)))}
      />
    </MobileAppShell>
  );
}

export default function MobileRemotePage() {
  return (
    <Suspense fallback={<div className="vc-mobile-shell bg-black p-4 text-xs text-zinc-400">Loading remote…</div>}>
      <RemotePageInner />
    </Suspense>
  );
}
