import type { Metadata, Viewport } from "next";
import "./globals.css";
import { SwRegistrar } from "../components/SwRegistrar";
import { UiDevInspector } from "../components/dev/UiDevInspector";

export const metadata: Metadata = {
  title: "VeloCanvas — Collaborative Visual Workspace & Meeting Co-Pilot",
  description:
    "Local-first Rust/WASM 60 FPS infinite canvas with team collaboration, live meeting co-pilot cues, Focus mode, and offline PWA support.",
  manifest: "/manifest.json",
  icons: {
    icon: [
      { url: "/icons/icon-192.svg", type: "image/svg+xml" },
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "VeloCanvas",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  viewportFit: "cover",
  themeColor: "#090d16",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className="antialiased bg-[var(--vc-bg)] text-[var(--vc-text)] overscroll-none">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[999] focus:px-3 focus:py-2 focus:rounded-lg focus:bg-sky-500 focus:text-slate-950 focus:font-semibold focus:text-sm"
        >
          Skip to main content
        </a>
        <SwRegistrar />
        <div id="main-content" className="min-h-screen w-full">
          {children}
        </div>
        <UiDevInspector />
      </body>
    </html>
  );
}
