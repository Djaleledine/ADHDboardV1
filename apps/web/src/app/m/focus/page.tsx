"use client";

import React, { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { MobileAppShell } from "../../../components/mobile/MobileAppShell";
import { MobileFocusTasks } from "../../../components/mobile/MobileFocusTasks";

function FocusPageInner() {
  const params = useSearchParams();
  const roomId = params.get("room") ?? undefined;
  return (
    <MobileAppShell
      title="Focus"
      roomId={roomId}
      desktopHref={roomId ? `/room/${encodeURIComponent(roomId)}` : "/"}
    >
      <MobileFocusTasks />
    </MobileAppShell>
  );
}

export default function MobileFocusPage() {
  return (
    <Suspense fallback={<div className="vc-mobile-shell p-4 text-xs text-[var(--vc-text-muted)]">Loading focus studio…</div>}>
      <FocusPageInner />
    </Suspense>
  );
}
