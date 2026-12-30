import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import {
  DEVICE_PREF_COOKIE_NAME,
  middleware,
  SESSION_COOKIE_NAME,
  shouldRedirectToMobile,
} from "../../apps/web/src/middleware";

const IPHONE_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";
const ANDROID_PHONE_UA =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36";
const IPAD_UA =
  "Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";
const ANDROID_TABLET_UA =
  "Mozilla/5.0 (Linux; Android 14; SM-X900) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
const DESKTOP_UA =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

describe("Automatic mobile redirect middleware & auth route guards", () => {
  it("keeps / accessible on phone UAs for the responsive landing page while redirecting /room/:id, /demo, and /dashboard", () => {
    const landingReq = new NextRequest("https://app.velocanvas.eu/?utm=launch", {
      headers: { "user-agent": IPHONE_UA },
    });
    expect(shouldRedirectToMobile(landingReq)).toBe(false);
    expect(middleware(landingReq).headers.get("location")).toBeNull();

    const cases: Array<{ from: string; expectedLocation: string; ua: string }> = [
      {
        from: "https://app.velocanvas.eu/room/board-1?share=abc",
        expectedLocation: "https://app.velocanvas.eu/m/room/board-1?share=abc",
        ua: ANDROID_PHONE_UA,
      },
      {
        from: "https://app.velocanvas.eu/demo?scenario=sales",
        expectedLocation: "https://app.velocanvas.eu/m/demo?scenario=sales",
        ua: IPHONE_UA,
      },
      {
        from: "https://app.velocanvas.eu/dashboard?tab=recent",
        expectedLocation: "https://app.velocanvas.eu/m/boards?tab=recent",
        ua: ANDROID_PHONE_UA,
      },
    ];

    for (const c of cases) {
      const req = new NextRequest(c.from, { headers: { "user-agent": c.ua } });
      expect(shouldRedirectToMobile(req)).toBe(true);
      const res = middleware(req);
      expect(res.status).toBe(307);
      expect(res.headers.get("location")).toBe(c.expectedLocation);
      const vary = res.headers.get("vary") ?? "";
      expect(vary).toContain("User-Agent");
      expect(vary).toContain("Sec-CH-UA-Mobile");
      expect(vary).toContain("Cookie");
    }
  });

  it("redirects when Sec-CH-UA-Mobile is ?1 even with minimal User-Agent", () => {
    const req = new NextRequest("https://app.velocanvas.eu/room/r-99?k=1", {
      headers: { "sec-ch-ua-mobile": "?1" },
    });
    expect(shouldRedirectToMobile(req)).toBe(true);
    const res = middleware(req);
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("https://app.velocanvas.eu/m/room/r-99?k=1");
  });

  it("never loops on /m/* or redirects excluded paths", () => {
    const excludedPaths = [
      "/m",
      "/m/room/board-1",
      "/m/demo",
      "/m/boards",
      "/api/boards",
      "/api/ai/cue-deck",
      "/_next/data/build-id/index.json",
      "/wasm/canvas_core.js",
      "/legal/privacy",
      "/login",
      "/signup",
    ];

    for (const path of excludedPaths) {
      const req = new NextRequest(`https://app.velocanvas.eu${path}`, {
        headers: {
          "user-agent": IPHONE_UA,
          "sec-ch-ua-mobile": "?1",
          cookie: `${DEVICE_PREF_COOKIE_NAME}=mobile`,
        },
      });
      expect(shouldRedirectToMobile(req)).toBe(false);
    }
  });

  it("respects vc_device_pref=desktop override and vc_device_pref=mobile force flag", () => {
    const phoneWithDesktopPref = new NextRequest(
      "https://app.velocanvas.eu/room/board-1?share=xyz",
      {
        headers: {
          "user-agent": IPHONE_UA,
          "sec-ch-ua-mobile": "?1",
          cookie: `${DEVICE_PREF_COOKIE_NAME}=desktop`,
        },
      }
    );
    expect(shouldRedirectToMobile(phoneWithDesktopPref)).toBe(false);
    const resDesktop = middleware(phoneWithDesktopPref);
    expect(resDesktop.headers.get("location")).toBeNull();

    const desktopWithMobilePref = new NextRequest("https://app.velocanvas.eu/demo?scenario=all", {
      headers: {
        "user-agent": DESKTOP_UA,
        cookie: `${DEVICE_PREF_COOKIE_NAME}=mobile`,
      },
    });
    expect(shouldRedirectToMobile(desktopWithMobilePref)).toBe(true);
    const resMobile = middleware(desktopWithMobilePref);
    expect(resMobile.status).toBe(307);
    expect(resMobile.headers.get("location")).toBe("https://app.velocanvas.eu/m/demo?scenario=all");
  });

  it("does not redirect desktop, iPad, or Android tablet User-Agents", () => {
    for (const ua of [DESKTOP_UA, IPAD_UA, ANDROID_TABLET_UA]) {
      const req = new NextRequest("https://app.velocanvas.eu/room/board-1", {
        headers: { "user-agent": ua },
      });
      expect(shouldRedirectToMobile(req)).toBe(false);
      expect(middleware(req).headers.get("location")).toBeNull();
    }
  });

  it("protects /dashboard and /settings/* when vc_session cookie is absent while keeping /m/boards local-first", () => {
    for (const path of ["/dashboard", "/settings", "/settings/billing"]) {
      const req = new NextRequest(`https://app.velocanvas.eu${path}`, {
        headers: { "user-agent": DESKTOP_UA },
      });
      const res = middleware(req);
      expect(res.status).toBe(307);
      const loc = new URL(res.headers.get("location")!);
      expect(loc.pathname).toBe("/login");
      expect(loc.searchParams.get("redirectTo")).toBe(path);
    }

    // /m/boards is local-first (IndexedDB + offline rooms) and must not hard-redirect guests
    const mobileBoardsGuest = new NextRequest("https://app.velocanvas.eu/m/boards?view=all", {
      headers: { "user-agent": IPHONE_UA },
    });
    expect(middleware(mobileBoardsGuest).headers.get("location")).toBeNull();

    const authed = new NextRequest("https://app.velocanvas.eu/dashboard", {
      headers: {
        "user-agent": DESKTOP_UA,
        cookie: `${SESSION_COOKIE_NAME}=signed-token-placeholder`,
      },
    });
    expect(middleware(authed).headers.get("location")).toBeNull();
  });
});
