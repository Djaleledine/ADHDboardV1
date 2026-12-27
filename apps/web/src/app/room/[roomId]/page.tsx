import React from "react";
import type { CompanySegment } from "@velocanvas/sync";
import { RoomClientLoader } from "./RoomClientLoader";

const VALID_SEGMENTS: ReadonlySet<string> = new Set<CompanySegment>([
  "sales",
  "engineering",
  "product_ops",
  "agencies",
  "regulated_enterprise",
]);

function firstParam(val: string | string[] | undefined): string | undefined {
  if (typeof val === "string") return val;
  if (Array.isArray(val) && typeof val[0] === "string") return val[0];
  return undefined;
}

export default async function RoomPage({
  params,
  searchParams,
}: {
  params: Promise<{ roomId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { roomId } = await params;
  const query = await searchParams;
  const rawShare = firstParam(query.share)?.trim();
  const rawSegment = firstParam(query.segment)?.trim();
  const initialShareToken = rawShare ? rawShare : undefined;
  const initialSegment =
    rawSegment && VALID_SEGMENTS.has(rawSegment)
      ? (rawSegment as CompanySegment)
      : undefined;

  return (
    <RoomClientLoader
      roomId={decodeURIComponent(roomId)}
      initialShareToken={initialShareToken}
      initialSegment={initialSegment}
    />
  );
}
