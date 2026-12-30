#!/usr/bin/env node
/**
 * VeloCanvas Mobile PWA & Security Header Audit (Node 22 native fetch, zero deps).
 *
 * Usage:
 *   node scripts/audit-mobile-pwa.mjs --base-url=https://adhdboardv1.vercel.app
 */

const baseUrlArg = process.argv.find((a) => a.startsWith("--base-url="));
const BASE_URL = (baseUrlArg ? baseUrlArg.slice("--base-url=".length) : process.env.AUDIT_BASE_URL ?? "http://127.0.0.1:3000").replace(/\/+$/, "");

const PHONE_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";
const DESKTOP_UA =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

const results = [];

function record(name, ok, detail) {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
}

async function checkRouteOk(pathname, headers = {}) {
  const res = await fetch(`${BASE_URL}${pathname}`, {
    redirect: "manual",
    headers,
    signal: AbortSignal.timeout(10_000),
  });
  return res;
}

async function run() {
  console.log(`[audit-mobile-pwa] Auditing ${BASE_URL}`);

  // 1. Core /m/* PWA routes
  for (const route of ["/m", "/m/offline", "/m/demo"]) {
    const res = await checkRouteOk(route, { "User-Agent": PHONE_UA });
    record(`GET ${route}`, res.status === 200, `status=${res.status}`);

    const csp = res.headers.get("content-security-policy") ?? "";
    const scriptSrc = csp
      .split(";")
      .map((s) => s.trim())
      .find((s) => s.startsWith("script-src")) ?? "";
    const cspOk =
      scriptSrc.includes("'nonce-") && !scriptSrc.includes("'unsafe-inline'");
    record(`CSP nonce strict on ${route}`, cspOk, scriptSrc || "missing CSP header");
  }

  // 2. Mobile manifest + icons
  const manifestRes = await checkRouteOk("/m/manifest.webmanifest");
  record("GET /m/manifest.webmanifest", manifestRes.status === 200, `status=${manifestRes.status}`);
  if (manifestRes.status === 200) {
    const manifest = await manifestRes.json();
    record(
      "Manifest standalone /m scope",
      manifest.start_url === "/m" && manifest.scope === "/m" && manifest.display === "standalone",
      `start_url=${manifest.start_url} scope=${manifest.scope} display=${manifest.display}`
    );
    const icons = Array.isArray(manifest.icons) ? manifest.icons : [];
    const seen = new Set();
    for (const icon of icons) {
      if (!icon?.src || seen.has(icon.src)) continue;
      seen.add(icon.src);
      const iconRes = await checkRouteOk(icon.src);
      record(`Icon ${icon.src}`, iconRes.status === 200, `status=${iconRes.status}`);
    }
  }

  // 3. Service Worker
  const swRes = await checkRouteOk("/sw.js");
  const swBody = swRes.status === 200 ? await swRes.text() : "";
  record(
    "GET /sw.js caches /m/offline & WASM",
    swRes.status === 200 && swBody.includes("/m/offline") && swBody.includes("canvas_core"),
    `status=${swRes.status} bytes=${swBody.length}`
  );

  // 4. Mobile UA auto-redirect & desktop override
  const phoneDemo = await checkRouteOk("/demo", { "User-Agent": PHONE_UA });
  const loc = phoneDemo.headers.get("location") ?? "";
  const vary = phoneDemo.headers.get("vary") ?? "";
  record(
    "Phone UA /demo -> /m/demo (307)",
    phoneDemo.status === 307 && loc.includes("/m/demo"),
    `status=${phoneDemo.status} location=${loc}`
  );
  record(
    "Vary header includes User-Agent/Sec-CH-UA-Mobile/Cookie",
    /user-agent/i.test(vary) && /sec-ch-ua-mobile/i.test(vary) && /cookie/i.test(vary),
    `vary=${vary}`
  );

  const overrideDemo = await checkRouteOk("/demo", {
    "User-Agent": PHONE_UA,
    Cookie: "vc_device_pref=desktop",
  });
  record(
    "vc_device_pref=desktop bypasses mobile redirect",
    overrideDemo.status === 200,
    `status=${overrideDemo.status}`
  );

  const desktopDemo = await checkRouteOk("/demo", { "User-Agent": DESKTOP_UA });
  record(
    "Desktop UA stays on /demo",
    desktopDemo.status === 200,
    `status=${desktopDemo.status}`
  );

  const failed = results.filter((r) => !r.ok);
  console.log(`\n[audit-mobile-pwa] ${results.length - failed.length}/${results.length} checks passed.`);
  if (failed.length > 0) {
    process.exit(1);
  }
}

run().catch((err) => {
  console.error("[audit-mobile-pwa] Fatal:", err);
  process.exit(1);
});
