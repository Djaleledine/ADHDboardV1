# VeloCanvas — 3D/4D Morphing Scroll Landing Page Blueprint

> **Scope:** Complete architectural, mathematical, visual, and engineering implementation plan to rebuild the VeloCanvas first page ([`apps/web/src/app/page.tsx`](apps/web/src/app/page.tsx)) into an Awwwards-grade, 60 fps **3D/4D morphing cube scrollytelling landing page** for both **Desktop (`1280×800+`)** and **Mobile (`360–430px`)** using **Three.js + GSAP ScrollTrigger + Native CSS Scroll-Driven Animations**.
>
> **Design Goal:** Surpass `https://alilibaha.com/` in visual craft, interactivity, mobile polish, startup speed, and **zero-jump fast-scroll stability** — while showcasing every real VeloCanvas dashboard capability and preserving 100% of the existing Workspace Hub functionality, strict CSP nonce security, Dark/Light/AMOLED themes, and EU sovereignty compliance.

---

## 1. Benchmark Audit: What `alilibaha.com` Gets Right vs. What We Will Surpass

A live end-to-end Chromium inspection of `https://alilibaha.com/` was performed on both **Desktop (`1280×800`)** and **Mobile (`390×844`)**, including rapid scroll-jump stress tests (`+6,248px`, `+18,000px`, `-23,000px`).

### 1.1 Strengths Worth Elevating
1. **Fixed Full-Viewport WebGL Stage (`Three.js`):** One persistent `<canvas>` layered behind crisp editorial typography creates seamless visual continuity across chapters.
2. **Tactile Physicality:** Instanced 3D cubes, procedural surface grain, cast ground shadows, and geometric shatter/reassembly transitions feel tangible rather than like flat vector art.
3. **Cohesive Per-Chapter Color Choreography:** Smoothly interpolating background tones and contrast-aware `--ink` CSS custom properties keeps header navigation legible across dramatically different chapter palettes.
4. **Editorial Personality:** Crisp grotesque typography paired with restrained graphic accents avoids sterile generic SaaS templates.

### 1.2 Concrete Flaws Observed on `alilibaha.com` (And How VeloCanvas Eliminates Every One)

| Observed Issue on `alilibaha.com` | Root Cause | VeloCanvas Solution (Engineered Better) |
| :--- | :--- | :--- |
| **3–10s fast-scroll desync & reverse playback** (jumping `-23,000px` replays skipped chapters in slow motion for >3s) | Both DOM panels (`#front`) and WebGL trail a slow fixed-rate `rAF` lerp over a `31,240px` (`39×` viewport) fake spacer track | **Dual-Track Zero-Jump Scroll Engine:** DOM copy binds strictly to native document flow (`0ms` lag). WebGL uses `dt`-independent damping **plus** velocity-aware lag clamping (`MAX_LAG = 1.15` chapters) so huge jumps morph directly to the destination in `≤ 320ms` without replaying skipped chapters. |
| **Empty chapter dead-zones** (stopping between fade curves leaves zero `<section>` mounted) | Fixed `#front` unmounts outgoing section before mounting incoming section | **Real Semantic Flow Sections + Overlapping Crossfades:** All sections remain real DOM landmarks (`opacity_A + opacity_B >= 1.0` at boundaries). `Cmd+F`, screen readers, keyboard `Tab`, and scrollbar scrubbing always land on visible content. |
| **Bloated `31,240px` (`39×` viewport) scroll fatigue** | 23 empty spacer `<div>` blocks (`165–190svh` each) | **Tight `7.5×` Viewport Rhythm (`~6,200px` desktop):** 7 high-density capability chapters (~`85–110svh` each) flowing directly into the interactive Workspace Hub. |
| **`>7s` blank preloader blocking `<h1>` on mobile/software WebGL** | Hero copy waits until Three.js cube-swarm preloader finishes | **SSR-First Instant LCP (`< 0.8s`):** Hero `<h1>`, subheadline, primary CTAs, and an inline SVG 4D tesseract crest paint on Frame 1 in SSR HTML. Three.js + GSAP load asynchronously and fade in over the crest with `CLS = 0`. |
| **Desktop custom cursor leaks onto mobile (`390×844`)** | Custom `<div class="cursor on">` not gated by pointer capability | **Zero fake cursors on touch:** Pointer parallax and hover tilt strictly gated behind `@media (hover: hover) and (pointer: fine)`. |
| **Mid-word headline breaks on mobile (`Entr` / `[3D] py`)** | Oversized inline 3D-substituted desktop wordmarks on narrow widths | **Dedicated Mobile Split-Stage Layout:** Upper `38svh` sticky 3D viewport + lower `62svh` frosted glass editorial cards using `clamp()` typography and `text-wrap: balance`. |
| **No Pause / Reduced-Motion / Low-Power escape hatch** | Continuous WebGL loop with no motion toggle | **WCAG 2.2.2 Pause/Play Toggle + `prefers-reduced-motion` + VeloCanvas `Low-Power Mode` + 2D Fallback:** Automatic FPS governor downgrades gracefully on 4 GB laptops or software GPUs. |
| **Unresponsive anchor jumps on desktop nav** | Virtual lerp conflicts with hash navigation | **Native Hash & GSAP `scrollTo` Alignment:** Clicking a chapter pill or nav link updates scroll position cleanly and converges the 4D geometry within `320ms`. |

---

## 2. Core Engineering Innovation: The Dual-Track Zero-Jump Scroll Engine

Why do most 3D landing pages break when users flick a trackpad, drag the scrollbar thumb, or swipe fast on iOS/Android?
- **CSS `scroll-snap`** violently hijacks fast momentum and traps users on skipped sections.
- **Wheel-event hijacking** breaks native momentum physics, trackpad inertia, and iOS rubber-banding.
- **GSAP `pin: true` stacked across 6+ sections** creates fragile `pin-spacer` height recalculations on mobile address-bar resize (`svh` vs `lvh`), causing visible jumps.
- **Naive `current += (target - current) * 0.06`** lags frames behind on 60Hz vs 120Hz displays and replays skipped sections in slow motion for seconds after rapid scrolling.

### 2.1 Our Zero-Jump Solution: Single Sticky Stage + Native Flow Chapters

Instead of pinning 6 separate sections or hijacking wheel events:

```
┌─────────────────────────────────────────────────────────────────────────┐
│ <header> Fixed Nav (56px, glass, ThemeToggle, Motion Pause, Sign Up)    │
│ ┌─────────────────────────────────────────────────────────────────────┐ │
│ │ CSS Scroll-Driven Progress Rail (animation-timeline: scroll(root))  │ │
│ └─────────────────────────────────────────────────────────────────────┘ │
├─────────────────────────────────────────────────────────────────────────┤
│ <div class="vc-stage-wrapper"> (position: relative; contains chapters)  │
│                                                                         │
│   ┌─ STICKY 3D/4D LAYER (position: sticky; top: 0; height: 100svh) ───┐ │
│   │  <canvas id="vc-4d-canvas">  (Three.js r17x, 1 InstancedMesh +    │ │
│   │   4D Tesseract Wireframe + 3D Bézier Data-Flow Arrows)            │ │
│   │  • Desktop: Right 55% focal zone (subtle left-offset camera)      │ │
│   │  • Mobile:  Top 38svh focal zone (FOV 52°, shifted Y camera)      │ │
│   └───────────────────────────────────────────────────────────────────┘ │
│                                                                         │
│   ┌─ NATIVE DOCUMENT-FLOW CHAPTERS (margin-top: -100svh; z-index: 10) ┐ │
│   │  Ch 0: Hero (100svh)               — 4D Breathing Tesseract       │ │
│   │  Ch 1: Rust/WASM Engine (95svh)    — Unfolded 8×8 Spatial Grid    │ │
│   │  Ch 2: Reactive Arrows (110svh)    — 3D Pipeline + Live Slider    │ │
│   │  Ch 3: 6-Card Full Suite (115svh)  — Voxel Morph (Gantt/Table/…)  │ │
│   │  Ch 4: Meeting Co-Pilot (95svh)    — Acoustic Prism + Focus Dim   │ │
│   │  Ch 5: Offline + Mobile QR (95svh) — Split Desktop ↔ Mobile Sync  │ │
│   └───────────────────────────────────────────────────────────────────┘ │
│                                                                         │
├─────────────────────────────────────────────────────────────────────────┤
│ Ch 6: Interactive Workspace Hub & EU Footer (Natural scroll height)     │
│ (5 Company Profile Tabs, Curated Templates, Cue Packs, Recent Rooms)    │
└─────────────────────────────────────────────────────────────────────────┘
```

**Why `position: sticky; top: 0; height: 100svh` (using `svh`!) eliminates mobile jumps:**
- Using `100svh` (Small Viewport Height) instead of `100vh` or `100dvh` guarantees that when Safari/Chrome mobile hides or shows the URL bar mid-scroll, the sticky WebGL canvas **never resizes or triggers a layout/ScrollTrigger jump**.
- Because every chapter is a real `<section>` in normal flow, fast-scrolling never fights browser inertia, never skips text, and never leaves a blank screen.

### 2.2 Frame-Rate-Independent Damping + Fast-Scroll Lag Clamping

We maintain **two distinct progress signals** (`0.0` → `6.0`, where integer values `0, 1, 2, 3, 4, 5, 6` correspond to the 7 chapters):

1. **`rawProgress` (`number`, updated passively via `ScrollTrigger.create({ trigger: stageRef, start: "top top", end: "bottom bottom", scrub: false, onUpdate })`):**
   - Drives **active chapter pills**, **ARIA current landmarks**, **scroll progress indicator**, and **DOM micro-interactions** with **`0ms` lag**.
   - Never delayed by lerping -> zero reverse-flashing of skipped text!

2. **`visualProgress` (`number`, updated inside Three.js `requestAnimationFrame`):**
   - Drives the **4D hypercube rotation**, **64-cube morph positions**, **camera parallax**, and **material color palette**.
   - Uses **exponential frame-rate-independent damping** (identical feel on 60Hz, 120Hz ProMotion, and 144Hz monitors) **combined with a maximum lag envelope (`MAX_LAG = 1.15` chapters)**:

```ts
/**
 * Frame-rate-independent exponential damp with fast-scroll lag clamping.
 * - Normal scroll: silky continuous 4D morph (lambda = 7.5).
 * - Fast flick / scrollbar drag (> 1.15 chapters away): clamps trail distance
 *   so the 4D hypercube warps directly into the destination chapter in ~280ms
 *   instead of replaying skipped chapters in slow motion.
 */
export function advanceScrollVisual(
  current: number,
  target: number,
  dtSeconds: number,
  reducedMotion: boolean
): number {
  if (reducedMotion) return target;

  const clampedDt = Math.min(dtSeconds, 0.05); // Protect against background-tab wake spikes
  const delta = target - current;

  // Snap when imperceptibly close (allows GPU idle sleep!)
  if (Math.abs(delta) < 0.0004) return target;

  // Fast-scroll envelope: never fall more than 1.15 chapters behind target
  const MAX_LAG = 1.15;
  let base = current;
  if (Math.abs(delta) > MAX_LAG) {
    base = target - Math.sign(delta) * MAX_LAG;
  }

  // Adaptive stiffness: snappier catch-up on fast jumps, silkier on slow scroll
  const lambda = Math.abs(target - base) > 0.6 ? 12.0 : 7.5;
  const factor = 1 - Math.exp(-lambda * clampedDt);
  return base + (target - base) * factor;
}
```

### 2.3 GSAP `ScrollTrigger` Configuration Rules (Anti-Jump Safeguards)
- **`ScrollTrigger.config({ ignoreMobileResize: true, limitCallbacks: true })`**: Prevents iOS Safari address-bar show/hide from firing costly `ScrollTrigger.refresh()` recalculations mid-gesture.
- **No `ScrollTrigger` `snap` property:** Users retain 100% control over scroll velocity.
- **`fastScrollEnd: true`** on secondary card entrance tweens: If a user blasts past a section, subtle DOM reveals resolve immediately to their final readable state (`opacity: 1, transform: none`) instead of getting stuck half-faded.
- **Native CSS Scroll-Driven Animations First** (per Modern Web Guidance):
  - Top scroll progress bar and chapter marker highlights use native `@supports ((animation-timeline: scroll()) and (animation-range: 0% 100%))` on the compositor thread with zero JS main-thread overhead, falling back cleanly to the existing passive `ScrollTrigger` progress callback on older browsers.

---

## 3. The 3D / 4D Morphing Cube Engine (`Three.js` + `GSAP`)

### 3.1 Why Vanilla `three` + `gsap` (No React Three Fiber)
| Decision | Why It Fits VeloCanvas |
| :--- | :--- |
| **Bundle Size** | Tree-shaken `three` (~98 KB gz) + `gsap` + `ScrollTrigger` (~26 KB gz) = **~124 KB total, 100% async-loaded** after First Contentful Paint. Zero `@react-three/fiber` / `three-stdlib` bloat or React 19 peer-dependency friction. |
| **Zero React Re-Renders** | All 60–120 fps matrix math runs in a pure imperative TypeScript engine (`TesseractEngine.ts`) outside React state. React only updates when the active integer chapter (`0..6`) changes or the user drags the live Chapter 2 interactive slider. |
| **Strict CSP Compatible** | Both `three` and `gsap` compile cleanly via Next.js Webpack/Turbopack with **zero** `'unsafe-eval'`, **zero** `new Function()`, and **zero** external CDN script tags — keeping [`buildCspHeader`](apps/web/src/middleware.ts#L90-L122) 100% intact. |
| **Clean GPU Disposal** | Explicit `dispose()` frees all `BufferGeometry`, `Material`, `InstancedMesh`, and `WebGLRenderer` resources on route unmount (e.g., when navigating to `/room/*`), preventing VRAM leaks into the Rust/WASM workspace. |

### 3.2 Real 4D Tesseract Mathematics (W-Axis Rotation & Stereographic Projection)

A **4D Hypercube (Tesseract)** lives in $\mathbb{R}^4$ with **16 vertices** and **32 edges**:
- Vertices: $v_i = (\pm 1, \pm 1, \pm 1, \pm 1)$ for $i \in \{0..15\}$ (binary bits of `i` give signs of `x, y, z, w`).
- Edges: Two vertices share an edge iff their 4-bit indices differ in exactly 1 bit (Hamming distance $= 1$).

Each frame, we rotate every 4D vertex in three orthogonal 4D planes — **XW** (inside-out inversion), **YW** (vertical 4D tumble), and **ZW** (depth fold) — driven continuously by `visualProgress` plus subtle idle drift:

```ts
export interface Vec4 { x: number; y: number; z: number; w: number; }

export function rotate4DAndProject(
  v: Vec4,
  axw: number,
  ayw: number,
  azw: number,
  wCameraDist = 3.2,
  scale3D = 1.65
): [number, number, number, number] {
  // 1. XW-plane rotation (produces the signature 4D inside-out hypercube inversion)
  const cxw = Math.cos(axw), sxw = Math.sin(axw);
  const x1 = v.x * cxw - v.w * sxw;
  const w1 = v.x * sxw + v.w * cxw;

  // 2. YW-plane rotation
  const cyw = Math.cos(ayw), syw = Math.sin(ayw);
  const y2 = v.y * cyw - w1 * syw;
  const w2 = v.y * syw + w1 * cyw;

  // 3. ZW-plane rotation
  const czw = Math.cos(azw), szw = Math.sin(azw);
  const z3 = v.z * czw - w2 * szw;
  const w3 = v.z * szw + w2 * czw;

  // 4. Perspective projection from 4D -> 3D
  const invW = 1 / (wCameraDist - w3);
  const factor = invW * scale3D;

  // Return projected (x, y, z) plus normalized w-depth [0..1] for color/thickness shading
  const wNorm = (w3 + 1.5) / 3.0;
  return [x1 * factor, y2 * factor, z3 * factor, Math.max(0, Math.min(1, wNorm))];
}
```

**How we render the 4D Tesseract with premium tactile depth (not thin ugly 1px GL_LINES):**
- `WebGL` `LINE` primitives are locked to `1px` width on Windows/ANGLE & Metal.
- Instead, we render all **32 tesseract edges** as a single **`THREE.InstancedMesh` of sleek chamfered cylinders/rods** (`32` instances = **1 draw call**), orienting each rod via `Quaternion.setFromUnitVectors(UP, dir)` and scaling its radius slightly by `wNorm` (edges closer in the 4th dimension glow brighter and thicker!).
- All **16 tesseract vertices** are rendered as a single **`THREE.InstancedMesh` of jewel-faceted octahedron/rounded-cube nodes** (`16` instances = **1 draw call**).

### 3.3 The Morphing 64-Cube Spatial Lattice (`1` Single `InstancedMesh` Draw Call)

Alongside the 4D Tesseract wireframe, **64 chamfered rounded cubes** (desktop; **27 cubes** on mobile) form a unified modular sculpture (`RoundedBoxGeometry` or bevelled `ExtrudeGeometry` baked once at startup = **1 draw call**).

Every chapter `c ∈ {0..6}` defines a pure mathematical **Formation Generator** returning for each cube `i ∈ {0..N-1}`:
- `position: Vector3`
- `rotation: Euler`
- `scale: Vector3` (allows cubes to stretch seamlessly into **Gantt bars**, **Table cells**, **Chart columns**, **Mobile phone slabs**, or **Floating Cue Cards**!)
- `color: Color` (interpolated in **HSL/OKLCH-like perceptual space** so color shifts stay rich and never pass through muddy gray!)
- `emissiveIntensity: number` (highlighting active nodes, R-Tree hits, or reactive formula outputs)

Between chapter `c` and `c + 1` at fractional blend `t ∈ [0, 1]`:
- We apply a **staggered per-cube morph wave** (`t_i = clamp((t * 1.35) - (waveDelay_i * 0.35), 0, 1)` passed through `smoothstep` / `cubicInOut`) so cubes ripple organically into their next formation like kinetic architecture instead of moving linearly like a rigid block!
- Total scene draw calls across the entire page: **≤ 5 draw calls total** (64 morph cubes + 32 tesseract struts + 16 vertex nodes + 3 glowing 3D Bézier flow arrows + soft ground shadow plane) -> effortless **60–120 fps** even on integrated GPUs and mid-range phones!

### 3.4 Curated Chromatic & Material Direction (Zero Generic Clichés)

Following our aesthetic guidelines (no purple-on-dark cliché, no neon grid backgrounds, no textureless plastic):
- **Physical Architectural Material:** Custom `MeshPhysicalMaterial` (Desktop Tier 3) / `MeshStandardMaterial` + custom Fresnel rim (`onBeforeCompile`, Tier 1–2 Mobile) giving cubes a **frosted anodized ceramic & architectural glass** sheen with crisp specular edge highlights and warm-to-cool key/rim studio lighting.
- **Theme-Aware Palette Choreography (Respects Dark, Light & AMOLED!):**
  - The engine observes `document.documentElement.classList` (`light` / `amoled` / default dark) via a lightweight `MutationObserver` and smoothly crossfades scene lighting & surface reflectivity whenever the user clicks [`ThemeToggle`](apps/web/src/components/ThemeToggle.tsx):
    - **Dark / AMOLED:** Deep architectural obsidian/slate stage with luminous **Cobalt Sapphire (`#2563eb`), Glacial Cyan (`#38bdf8`), Emerald Mint (`#10b981`), Warm Amber (`#f59e0b`), and Coral Rose (`#fb7185`)** cube accents.
    - **Corporate Light:** Crisp porcelain/warm-paper studio stage (`#f1f5f9` → `#f8fafc`) with **Deep Cerulean (`#0369a1`), Forest Emerald (`#047857`), Terracotta Amber (`#d97706`), and Slate Graphite (`#1e293b`)** physical cubes casting soft architectural contact shadows!

---

## 4. 7-Chapter Scrollytelling Choreography (Highlighting VeloCanvas Capabilities)

Each chapter pairs a **3D/4D cube formation morph** with concise, high-impact copy and **real interactive proof** of VeloCanvas's dashboard capabilities.

| Ch | Scroll Range | VeloCanvas Capability | 3D / 4D Morphing Cube Formation | Dynamic Palette Accent | Interactive UI Proof |
| :---: | :---: | :--- | :--- | :--- | :--- |
| **0** | `0% – 14%` | **Hero — Spatial Workspace OS** | **4D Breathing Tesseract:** 16 vertices + 32 glowing struts performing continuous XW/YW inside-out 4D inversion; 64 nested micro-cubes orbiting inside the inner hypercube core. | Royal Cobalt & Cyan (`#2563eb` / `#38bdf8`) | Instant SSR `<h1>` (*"Think in Dimensions, Not Tabs"*), `Watch Live Demo`, `Start Free EU Workspace`, and direct Room Slug / Instant Sandbox launcher. |
| **1** | `14% – 28%` | **Rust/WASM Infinite Canvas** | **Unfolded `8×8` Isometric Spatial Grid:** The 4D tesseract unfolds outward flat into an infinite tiled canvas; bright cyan R-Tree bounding pulses sweep across clusters (`<0.1ms` spatial queries). | Electric Cyan & Slate (`#0ea5e9` / `#38bdf8`) | Live telemetry badge strip (`Rust/WASM R-Tree · <0.1 ms · 60 fps on 4 GB RAM · 0 Cloud Lag`) + hover-to-ping spatial tile highlight. |
| **2** | `28% – 44%` | **Reactive Arrows & Live Named Variables** | **3-Cluster 3D Data-Flow Pipeline:** Cubes split into **Input Slider Stack → Formula Prism → Live 3D Chart Bars** connected by **3 glowing 3D Bézier spline arrows** with travelling shader light packets. | Emerald & Gold (`#10b981` / `#f59e0b`) | **Real Interactive Micro-Widget on the Landing Page:** Visitor drags `seats` (`50 → 100`) right in the chapter card and watches **BOTH** the DOM formula (`seats * hourly_rate * (1 - discount)` → `€5,100` → `€10,200`) **AND** the 3D WebGL chart cubes scale up live! |
| **3** | `44% – 60%` | **Full 6-Card Operational Suite** | **Kinetic Voxel Morph Cascade:** Cubes stretch and lock into **3D Gantt Timeline bars**, then re-grid into a **Live Table matrix**, extrude into a **KPI Donut/Bar Chart**, orbit into a **Mind-Map constellation**, and crystallize into a **Decision Gate prism**. | Amber, Coral & Sky (`#f59e0b` / `#fb7185` / `#38bdf8`) | 6 clickable suite chips (**Gantt · Table · Chart · Slider · Mind-Map · Decision**) — clicking any chip immediately morphs the 3D cube sculpture into that card's 3D form via GSAP! |
| **4** | `60% – 74%` | **Live Meeting Co-Pilot & Focus Mode** | **Acoustic Resonance Core + Focus Spotlight:** Outer 48 cubes dim and drift calmly into blurred peripheral depth (visually demonstrating **Hyperfocus dimming**), while the central 16 cubes pulse smoothly like an audio prism projecting crisp floating Cue Cards. | Deep Teal & Mint (`#0d9488` / `#34d399`) | Interactive 3-state mode toggle preview (**Corporate Clean / Focus / Meeting Co-Pilot**) that shifts cube density and peripheral calm in real time. |
| **5** | `74% – 88%` | **Local-First CRDT & Mobile Companion** | **Split Twin-Stage Sync:** Cube lattice divides into a wide **Desktop Board Monolith** (left) and a sleek vertical **Mobile Companion Slab** (right), with colored CRDT delta cubes streaming bidirectionally across a luminous QR pairing bridge. | Crisp Cobalt & Pearl (`#3b82f6` / `#e2e8f0`) | Highlights IndexedDB offline-first persistence, 60s Voice Brain-Dump, Camera Scan, and instant QR pairing + 1-tap `Open Mobile Companion (/m)` button. |
| **6** | `88% – 100%` | **EU Sovereignty & Workspace Launchpad** | **4D Tesseract Architectural Halo:** Cubes gracefully re-assemble into a serene, slow-drifting 4D halo receding behind the interactive hub so form controls have 100% visual clarity. | Sovereign Emerald & Sky (`#047857` / `#0369a1`) | **Preserves 100% of existing [`page.tsx`](apps/web/src/app/page.tsx) Hub:** 5 WCAG Company-Type Profile Tabs, Curated Templates (*Connected Live Workflow*, etc.), Starter Cue Packs, Recent Rooms, and EU Frankfurt (`fra1`) / Amsterdam (`ams`) legal footer. |

---

## 5. Desktop vs. Mobile Responsive Architecture (And Middleware Fix)

### 5.1 Critical Pre-Requisite: Fix Forced Mobile Redirect on `/`

Currently, [`apps/web/src/middleware.ts`](apps/web/src/middleware.ts#L137-L150) has:
```ts
if (pathname === "/") return "/m";
```
This currently prevents smartphones from ever viewing the landing page at `/`!

**Required Change in [`apps/web/src/middleware.ts`](apps/web/src/middleware.ts):**
- **Keep `/` accessible on both PC and Mobile** so every mobile visitor experiences the 3D/4D scrolling landing page first!
- **Keep automatic mobile redirects for app/workspace routes:**
  - `/room/[roomId]` → `/m/room/[roomId]` (preserves `?template=` and `?share=`)
  - `/demo` → `/m/demo`
  - `/dashboard` → `/m/boards`
- **Respect explicit cookie preference:** If a returning user tapped **"Mobile App"** (`vc_device_pref=mobile`), keep offering a prominent top-of-page **"Open Mobile App"** button (or optional redirect only when `vc_device_pref=mobile` is explicitly set, never blocking first-time mobile visitors from `/`).
- Update [`tests/unit/middleware-mobile-redirect.test.ts`](tests/unit/middleware-mobile-redirect.test.ts) (if present) to match the updated `/` policy.

### 5.2 Desktop (`>= 1024px`) vs. Tablet (`768–1023px`) vs. Mobile (`< 768px`) Layout Matrix

| Dimension | Desktop (`>= 1024px`) | Tablet (`768–1023px`) | Mobile (`< 768px`) |
| :--- | :--- | :--- | :--- |
| **3D Canvas Stage** | Full-bleed `100vw × 100svh` sticky; camera offset shifts 4D cube to **right 54%** of viewport so left column copy has unobstructed contrast | Full-bleed sticky; camera centered slightly right (`+18%`) | Sticky full viewport with **camera shifted upward** (`+0.85` Y) so the 4D hypercube floats cleanly in the **top `38svh` theater zone** |
| **Chapter Copy Card** | Left editorial column (`max-w-[520px]`), generous whitespace, subtle glass backing only on interactive widgets | Left-aligned `max-w-[460px]` glass panel | Bottom-anchored editorial glass sheet (`margin-top: 40svh`, `rounded-2xl`, `backdrop-blur-md`, `max-w-full`) gliding cleanly under the 3D cube |
| **Cube Instance Count** | `64` morph cubes + `32` tesseract struts + `16` vertices | `48` morph cubes + `32` struts + `16` vertices | `27` (`3×3×3`) morph cubes + `32` struts + `16` vertices |
| **Device Pixel Ratio** | `Math.min(window.devicePixelRatio, 2)` | `Math.min(window.devicePixelRatio, 1.75)` | `Math.min(window.devicePixelRatio, 1.5)` |
| **Lighting & Shadows** | Physical material + 3-point studio lighting + soft contact ground plane | Standard + Fresnel rim | Standard + lightweight custom Fresnel rim (0 shadow maps = crisp 60fps & cool battery) |
| **Typography Scale** | `clamp(3.25rem, 5.2vw, 4.75rem)` Hero `<h1>`, tight `-0.03em` tracking | `clamp(2.5rem, 5vw, 3.5rem)` | `clamp(2rem, 8.5vw, 2.75rem)` with `text-wrap: balance` (never splits words mid-syllable) |
| **Chapter Navigation** | Right-edge vertical floating 7-dot chapter rail (desktop only) + top scroll progress line | Top scroll progress line | Compact top sticky bar (`Logo` + `Motion Pause` + `Theme` + `Launch` CTA, `<= 52px` tall) + top scroll progress line |
| **Pointer Interaction** | Subtle magnetic tilt (`±8°` camera parallax) on `pointer: fine` devices only | Touch drag spin on 3D cube optional | Touch-passive scrolling (`touch-action: pan-y`) so the canvas **never blocks vertical swipe scrolling**! |

---

## 6. Adaptive Quality Governor, Accessibility & Core Web Vitals

### 6.1 Four-Tier Automatic Performance Governor (`qualityTier.ts`)

VeloCanvas prides itself on running smoothly on **4 GB laptops and mid-range phones**:

1. **Tier 3 — Ultra (Desktop Discrete/Apple Silicon GPU):** `64` cubes, `dpr <= 2`, `MeshPhysicalMaterial`, subtle ground contact shadow, smooth 4D glow.
2. **Tier 2 — Balanced (Integrated Laptop GPU / Tablet):** `48` cubes, `dpr <= 1.5`, `MeshStandardMaterial` + Fresnel rim, no real-time shadow pass.
3. **Tier 1 — Mobile / Battery-Conscious (`< 768px` or `navigator.hardwareConcurrency <= 4` or `deviceMemory <= 4`):** `27` cubes, `dpr <= 1.5`, simplified vertex-color + Fresnel shader, 0 post-processing.
4. **Tier 0 — Static / Fallback (`prefers-reduced-motion: reduce`, VeloCanvas `lowPowerMode === true`, user clicked **Pause Motion**, or WebGL2 unavailable / `webglcontextlost`):**
   - Renders a crisp, zero-GPU **Canvas 2D / Inline SVG 4D Tesseract Blueprint Illustration** that updates cleanly per chapter with zero spinning or WebGL memory usage.
- **Live FPS Watchdog:** During the first 3 seconds of active scrolling, if median frame delta exceeds `42ms` (`< 24 fps`) for 45 consecutive frames, automatically step down 1 tier (`3 → 2 → 1 → 0`) and remember the tier for the session.
- **Idle GPU Sleep (`on-demand rAF`):** When the user stops scrolling (`|target - visual| < 0.0004`), motion is paused, or `document.visibilityState === "hidden"`, drop from 60fps to either `0 fps` (paused/hidden) or a gentle `30 fps` idle breathing tick — saving laptop/phone battery!

### 6.2 Accessibility & Motion Safety (WCAG 2.1 AA + 2.2.2)
- **Visible Pause/Play Motion Button in Top Nav:** Every visitor (even without OS reduced-motion enabled) can pause the 4D ambient animation at any moment (WCAG 2.2.2). Label toggles cleanly between `"Pause 3D motion"` and `"Resume 3D motion"` (without combining conflicting `aria-pressed`).
- **Respect `@media (prefers-reduced-motion: reduce)`:** Opt-in CSS scroll animations inside `@media (prefers-reduced-motion: no-preference)`; in reduced-motion mode, the 4D cube snaps cleanly to static architectural chapter keyframes with zero continuous motion and `opacity: 1` on all text.
- **Zero Flashes Above 3 Hz (WCAG 2.3.1):** All color & emissive transitions interpolate smoothly over `>= 300ms`.
- **Keyboard & Screen Reader Parity:** `<canvas id="vc-4d-canvas" aria-hidden="true" tabIndex={-1}>` is strictly decorative; all copy, CTAs, live variable sliders, suite switcher chips, and company profile tabs live in semantic `<section>` / `<button>` / `<input>` DOM elements with high-contrast `:focus-visible` rings.

### 6.3 Core Web Vitals & Strict CSP Verification
- **LCP (`< 0.8s`):** Hero `<h1>`, subheadline, CTAs, and inline SVG tesseract crest render in the initial SSR HTML response. No JavaScript loader screen or spinner blocks the hero.
- **CLS (`0.00`):** Fixed `svh` chapter heights, explicit aspect ratios, and `content-visibility: auto; contain-intrinsic-size: auto 900px` on the below-the-fold Workspace Hub section prevent layout shift.
- **INP (`< 50ms`):** Three.js bundle loads asynchronously via `next/dynamic(..., { ssr: false })` and yields to the main thread (`scheduler.yield()` fallback) before compiling shaders; all scroll listeners are passive (`{ passive: true }`).
- **CSP Compatibility:** Verified against [`apps/web/src/middleware.ts`](apps/web/src/middleware.ts#L90-L122):
  - `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' 'wasm-unsafe-eval'` -> **100% compatible** with bundled `three` + `gsap`.
  - Zero external fonts, zero external CDN GLTF/HDRI fetches (all geometry and studio environment lighting generated procedurally in-memory via `PMREMGenerator` + `RoomEnvironment` — **zero network asset requests**, works 100% offline/air-gapped!).

---

## 7. File Architecture & Module Breakdown

```text
apps/web/
├── package.json                                # Add: "three", "gsap"; devDeps: "@types/three"
├── src/
│   ├── middleware.ts                           # Allow "/" on mobile (keep /room/*, /demo, /dashboard -> /m/*)
│   ├── app/
│   │   ├── page.tsx                            # New composition: Nav + Sticky 4D Stage + 7 Chapters + WorkspaceHubSection
│   │   └── globals.css                         # Native CSS Scroll-Driven progress rail + chapter transitions + svh helpers
│   └── components/
│       └── landing/
│           ├── LandingNav.tsx                  # Fixed glass nav (56px), Motion Pause button, ThemeToggle, AccountMenu, Mobile App link
│           ├── ScrollProgressRail.tsx          # Native CSS animation-timeline: scroll(root) progress bar + desktop 7-dot chapter rail
│           ├── TesseractCanvasHost.tsx         # Dynamic client wrapper (SSR SVG crest -> async WebGL fade-in + error/context-lost boundary)
│           ├── WorkspaceHubSection.tsx         # Extracted existing 5-profile tabs, templates, cue packs, recent rooms & EU footer
│           ├── chapters/
│           │   ├── HeroChapter.tsx             # Ch 0: Instant SSR headline, CTAs, Room Slug + Instant Sandbox launcher
│           │   ├── EngineChapter.tsx           # Ch 1: Rust/WASM spatial metrics & R-Tree tile telemetry
│           │   ├── ReactiveArrowsChapter.tsx   # Ch 2: Live interactive seats slider (50->100) driving BOTH DOM ROI & 3D cube chart!
│           │   ├── SuiteShowcaseChapter.tsx    # Ch 3: 6 interactive capability chips morphing the 3D cubes live
│           │   ├── CoPilotFocusChapter.tsx     # Ch 4: Corporate / Focus / Meeting Co-Pilot live preview toggle
│           │   └── MobileSyncChapter.tsx       # Ch 5: Local-first CRDT + Mobile Companion QR pairing showcase
│           └── engine/
│               ├── math4d.ts                   # Pure 4D tesseract vertices/edges, XW/YW/ZW rotations, stereographic projection
│               ├── scrollDamp.ts               # advanceScrollVisual() dt-independent damping + fast-scroll lag clamp
│               ├── formations.ts               # 7 deterministic 3D/4D cube formation generators (64/48/27 instances) + palette tables
│               ├── flowArrows3d.ts             # 3D Bézier spline arrows + custom GLSL travelling pulse shader (Ch 2 & Ch 5)
│               ├── qualityTier.ts              # Device/FPS/Low-Power/Reduced-Motion adaptive tier governor
│               └── TesseractEngine.ts          # Imperative Three.js WebGL2 engine (InstancedMesh, RoomEnvironment, theme observer, dispose)
```

---

## 8. Phased Implementation Plan

### Phase 1 — Dependencies, Middleware & Pure 4D/Scroll Math Core
1. Add `three`, `gsap`, and `@types/three` to [`apps/web/package.json`](apps/web/package.json).
2. Update [`apps/web/src/middleware.ts`](apps/web/src/middleware.ts#L137-L150) so `/` renders the responsive 3D/4D landing page on both mobile and PC (while `/room/*`, `/demo`, `/dashboard` continue auto-redirecting to `/m/*`).
3. Implement pure, unit-testable math modules:
   - `engine/math4d.ts` (16 vertices, 32 edges, 4D rotations, stereographic projection)
   - `engine/scrollDamp.ts` (`advanceScrollVisual` with fast-scroll lag clamp)
   - `engine/formations.ts` (all 7 morphing cube formations + Dark/Light/AMOLED theme color palettes)
4. Add unit tests (`tests/unit/landing-4d-math.test.ts`) verifying:
   - Exact 16 vertices & 32 edges of the 4D hypercube (zero NaN projections across all angles).
   - Fast-scroll clamp converges from chapter `0 → 6` in `< 350ms` simulated time without overshooting or stalling.

### Phase 2 — Three.js 4D Morphing Engine & Adaptive Quality Governor
1. Build `engine/qualityTier.ts` (Tier 3/2/1/0 detection, FPS watchdog, `webglcontextlost` recovery).
2. Build `engine/flowArrows3d.ts` (procedural `TubeGeometry` Bézier curves + custom GLSL dash-flow shader for Chapter 2 reactive arrows and Chapter 5 CRDT sync beam).
3. Build `engine/TesseractEngine.ts`:
   - Procedural `RoomEnvironment` lighting (zero external HDRI files!).
   - Single `InstancedMesh` for `64/48/27` chamfered cubes + single `InstancedMesh` for `32` tesseract struts + single `InstancedMesh` for `16` vertices.
   - Live API hooks: `setScrollTarget(progress)`, `setLiveSeatsValue(val)` (Chapter 2 interactive bar scaling), `setSuiteSubMode(kind)` (Chapter 3 interactive chip morph), `setFocusModePreview(mode)` (Chapter 4 dimming), `setPaused(bool)`, `syncThemeFromDom()`, `dispose()`.
4. Build `TesseractCanvasHost.tsx` with SSR inline SVG 4D crest + `dynamic(() => import(...), { ssr: false })` smooth fade-in.

### Phase 3 — Editorial Scrollytelling Chapters, GSAP ScrollTrigger & CSS Scroll-Driven Rail
1. Extract existing Hub UI from [`apps/web/src/app/page.tsx`](apps/web/src/app/page.tsx) into `WorkspaceHubSection.tsx` (zero regression to company tabs, templates, cue packs, recent rooms, or EU footer).
2. Implement `LandingNav.tsx` (with WCAG Motion Pause button, `ThemeToggle`, `AccountMenuButton`, and Mobile App link) + `ScrollProgressRail.tsx` (native CSS `animation-timeline: scroll(root)` + JS fallback).
3. Build Chapters 0–5 (`HeroChapter` through `MobileSyncChapter`), wiring:
   - Single `GSAP ScrollTrigger` master progress tracker on the sticky wrapper (`ignoreMobileResize: true`, `fastScrollEnd: true`, zero wheel hijacking).
   - Chapter 2 live `seats` slider (`50 → 100`) driving both DOM ROI (`€5,100 → €10,200`) and the 3D WebGL bars.
   - Chapter 3 clickable 6-card suite chips morphing the 3D cubes on demand.
   - Chapter 4 interactive Corporate / Focus / Co-Pilot mode preview.
4. Add responsive CSS rules in [`apps/web/src/app/globals.css`](apps/web/src/app/globals.css) (`100svh` sticky stage, `text-wrap: balance`, `content-visibility: auto`, `@supports (animation-timeline: scroll())`, `@media (prefers-reduced-motion: no-preference)`).

### Phase 4 — Live Cross-Device & Fast-Scroll Stress Verification
Run automated Playwright + live Chromium checks across **Desktop (`1280×800`)**, **Mobile (`390×844`)**, **Dark / Light / AMOLED themes**, and **Reduced Motion**:
1. **Instant LCP Check:** Hero `<h1>` and CTAs visible immediately at `t < 800ms` (even with WebGL disabled or throttled).
2. **Fast-Scroll Stress Test (Anti-Jump Proof):**
   - Execute rapid wheel jumps: `0 → +3,500px → +6,000px → -5,000px → 0` in `< 500ms`.
   - Assert: `0` layout shifts, `0` empty dead-zones (active chapter text always `opacity === 1`), `visualProgress` converges within `350ms` of scroll stop, and zero skipped chapters flash backward!
3. **Interactive 3D Sync Test:**
   - Drag Chapter 2 `seats` slider `50 → 100` -> confirm DOM ROI updates `€5,100 → €10,200` and WebGL engine receives `liveSeats = 100`.
   - Click Chapter 3 `Gantt`, `Table`, `Mind-Map`, `Decision` chips -> confirm smooth 3D morph with `0` console/WebGL errors.
4. **Mobile Parity (`390×844`):**
   - Verify visiting `/` directly on a mobile User-Agent renders the 3D/4D landing page (not redirected away), `0px` horizontal overflow, top `38svh` 3D theater + bottom `62svh` readable glass cards, zero leaked custom cursors, zero mid-word headline wraps, and smooth native vertical touch scrolling.
5. **Security & Accessibility Audit:**
   - `0` CSP violations, `0` console errors, `0` 404/401 network errors, **Pause Motion** button halts rAF immediately, Light Mode contrast `>= 4.5:1` across all 7 chapters.
