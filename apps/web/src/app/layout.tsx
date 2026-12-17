import type { Metadata, Viewport } from "next";
import "./globals.css";
import { SwRegistrar } from "../components/SwRegistrar";

export const metadata: Metadata = {
  title: "ADHDboardV1 — Rust-First Hyperfocus Infinite Whiteboard",
  description:
    "Rust-first local-first 60 FPS infinite whiteboard, ADHD Hyperfocus studio, mobile voice & sketch capture, and live workflow engine.",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "ADHDboardV1",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: "#0b0f19",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className="antialiased bg-[#0b0f19] text-slate-100 overscroll-none">
        <SwRegistrar />
        {children}
      </body>
    </html>
  );
}
