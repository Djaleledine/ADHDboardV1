import React from "react";
import { RoomClientLoader } from "./RoomClientLoader";

export default async function RoomPage({
  params,
}: {
  params: Promise<{ roomId: string }>;
}) {
  const { roomId } = await params;
  return <RoomClientLoader roomId={decodeURIComponent(roomId)} />;
}
