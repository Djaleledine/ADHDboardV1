import type React from "react";
import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import { headers } from "next/headers";
import "./globals.css";
import { SwRegistrar } from "../components/SwRegistrar";
import { UiDevInspector } from "../components/dev/UiDevInspector";

const inter = Inter({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-inter",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-jetbrains-mono",
});

const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem("velocanvas_theme");if(t!=="light"&&t!=="dark"&&t!=="amoled"){t=window.matchMedia&&window.matchMedia("(prefers-color-scheme: light)").matches?"light":"dark";}var c=t==="amoled"?"dark amoled":t;document.documentElement.className=c;var tc=t==="light"?"#e3edf5":t==="amoled"?"#000000":"#090d16";var m=document.querySelector('meta[name="theme-color"]');if(m){m.setAttribute("content",tc);}else if(document.head){m=document.createElement("meta");m.setAttribute("name","theme-color");m.setAttribute("content",tc);document.head.appendChild(m);}}catch(_){document.documentElement.className="dark";}})();`;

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

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const hdrs = await headers();
  const nonce = hdrs.get("x-nonce") ?? undefined;

  return (
    <html
      lang="en"
      className={`${inter.variable} ${jetbrainsMono.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script
          nonce={nonce}
          suppressHydrationWarning
          dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }}
        />
      </head>
      <body className="font-sans antialiased bg-[var(--vc-bg)] text-[var(--vc-text)]">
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
