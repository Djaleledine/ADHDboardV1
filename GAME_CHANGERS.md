# VeloCanvas — Game Changers, Competitive Positioning & B2B Playbooks

> **Status:** Positioning & Sales Enablement Document (aligned to the [2026-12-27 Enterprise Rust-First Meeting OS Design Specification](docs/superpowers/specs/2026-12-27-enterprise-rust-meeting-os-design.md))
> **License:** Open-Core — **MIT** core client, Rust/WASM engine, CRDT sync, and community server; commercial **`ee/`** package for SAML 2.0, SCIM 2.0, and SIEM Audit Logs
> **Brand Note:** **VeloCanvas** is the B2B evolution of the `ADHDboardV1` prototype. Neuro-inclusive **Focus / Hyperfocus Mode** remains a first-class workspace toggle—now framed without consumer gamification clutter or medical stigma.

---

## Transparency Notice: Engineering Targets & Milestone Scope

Enterprise buyers lose trust when vendors blur shipped capabilities, roadmap items, and aspirational numbers. Every capability in this document is mapped to its concrete delivery phase:

| Milestone | Scope | Buyer Fit |
| :--- | :--- | :--- |
| **Milestone 1 (M1)** | Hardened Rust/WASM core (`crates/canvas-core`), security fixes (sandboxed `CodeCellNode`, CSP/HSTS, magic-byte blob validation, local PDF worker), nested Yjs CRDT v2, 4 Workspace Modes, 5 Company-Type Tabs, Tier-1 Meeting Co-Pilot (Cue Stage, `1–9` switcher, Private Pop-Out HUD, AI Deck Builder + Dry-Run Simulator, local mic/timer, pluggable Streaming STT, P2P WebRTC huddle behind `CallTransport`). | Design partners, technical evaluators, individual teams (MIT local-first & community self-host). |
| **Milestone 2 (M2)** | Multi-tenant Control Plane (OIDC + Magic-Link, `Org -> Workspace -> Board`, RBAC), short-lived WS tickets, revocable `?share=<token>` links, PostgreSQL + S3/R2/MinIO + Redis Pub/Sub horizontal sync, 1-command **Docker Compose** appliance, threaded comments/`@mentions`, webhooks. | Paid Team SaaS & single-node Self-Hosted B2B deployments. |
| **Milestone 3 (M3)** | Manifest V3 Chrome Extension (Google Meet & MS Teams live-caption bridge), Zoom Meeting SDK (Component View) + LiveKit SFU `CallTransport`, **`ee/`** (SAML 2.0, SCIM 2.0, SIEM Audit Logs), Kubernetes **Helm Chart**, Prometheus/OTel metrics, 2-way Jira / Linear / GitHub Issues / Slack adapters. | Regulated & large-scale Enterprise contracts. |

*Note on performance figures:* Hardware numbers such as `< 0.1 ms` cue trigger latency, `< 150 MB` JS+WASM heap footprint, and `< 1%` idle CPU usage are **engineered design budgets** enforced by the architecture and CI benchmark gates—not unverified marketing averages. No third-party compliance certifications (e.g., SOC 2, ISO 27001) or customer case-study metrics are claimed prior to independent verification.

---

## 1. Executive Thesis: Why Companies Switch to VeloCanvas

Mid-market and enterprise teams do not lack productivity tools—they suffer from **fragmented execution across four broken layers**:

1. **Tool Sprawl & Context Collapse:** Teams sketch in Miro or FigJam, track decisions in Notion, run calls in Zoom or Google Meet, scramble through static slide decks/battlecards in another tab, and manually copy outcomes into Jira, Linear, or GitHub. Critical context fractures every time a meeting ends.
2. **Heavy Whiteboards That Fail on Corporate & Budget Hardware:** Most browser whiteboards are built on heavy JS/DOM or unoptimized WebGL loops. On 4 GB Chromebooks, older Windows laptops, virtual desktop infrastructure (VDI), or budget Android phones, large boards stutter, drain laptop batteries, and push memory past browser limits.
3. **Live-Call Scrambling—or Creepy Meeting Bots:** Sales reps, architects, and consultants lose momentum digging for objection answers, pricing calculators, or architecture notes mid-call. Existing "AI copilot" tools solve this by injecting **visible third-party notetaker bots** into external calls—creating friction with prospects, compliance pushback from legal teams, and 1.5–3 second cloud trigger delays.
4. **Cloud-Only Vendor Lock-In & Data Residency Risk:** Regulated European, financial, healthcare, and public-sector teams cannot send proprietary architecture diagrams, client discovery notes, or call transcripts through multi-tenant US clouds and third-party CDN/AI pipelines.

**VeloCanvas unifies spatial collaboration, live bot-free meeting cues, local-first offline resilience, and EU/sovereign self-hosting inside a single Rust/WASM engine engineered to stay fast on modest hardware.**

---

## 2. The 5 Core Game-Changing Differentiators

### Game-Changer 1: Live Call Cue Deck (AI + User-Programmed Word & Timing Notes)

**What it does:** Turns any board into a live, reactive **Meeting Co-Pilot** that surfaces the exact card, objection response, pricing sheet, or agenda check right as a topic is spoken or a time-box arrives—**without injecting a visible bot into the call**.

* **Universal Meeting Surface (No Forced Platform Switch):**
  * **Built-in WebRTC Huddles (M1 P2P → M3 LiveKit SFU):** Drop straight into a board huddle behind a swappable `CallTransport` interface.
  * **Google Meet & MS Teams (M3 Chrome Extension):** Google Meet and Teams forbid third-party `<iframe>` embedding (`X-Frame-Options` / CSP `frame-ancestors`). Rather than fighting browser policy or adding a bot, VeloCanvas uses a lightweight **Manifest V3 Chrome Extension** that reads Meet/Teams live captions directly in the browser and bridges chunks over `BroadcastChannel`/local WebSocket at **\$0 recurring transcription COGS and near-zero RAM**.
  * **Zoom (M3 Meeting SDK):** Embeds Zoom Component View directly in the Call Dock for teams standardized on Zoom.
  * **Local Mic + Pluggable Streaming STT (M1+):** Zero-setup microphone transcription + deterministic call timer out of the box; optional BYOK cloud STT (e.g., Deepgram, OpenAI Realtime) or **self-hosted Whisper server** running alongside Ollama inside the customer VPC.
* **Deterministic Rust/WASM Trigger Engine (`cue_engine.rs`):** Case-insensitive, word-boundary-aware multi-phrase keyword matching, synonym sets, per-rule cooldowns, priority ranking, and an elapsed-call timer wheel—executing in **`< 0.1 ms` per transcript chunk** locally in the Web Worker. Zero round-trip wait for an LLM just to open a planned slide.
* **AI Pre-Call Deck Builder & Dry-Run Simulator:** Paste a meeting agenda, RFP, or discovery brief to auto-generate structured canvas cards and `CallCueRule[]` triggers via BYOK (OpenAI, Anthropic, Gemini) or **local Ollama**. Before the call, run the **Dry-Run Simulator**—type mock spoken phrases or scrub the call clock to rehearse cue transitions safely.
* **Live Presentation UX Built for Real Humans:**
  * **GPU-Composited Cue Stage:** Smooth `transform`/`opacity` slide transitions (automatically disabled in Low-Power mode and under `prefers-reduced-motion`).
  * **Instant Manual Override:** Numbered quick-switch dock (`1–9`), arrow keys (`←/→`), mobile swipe, and `Cmd+K` jump—AI assists, the presenter drives.
  * **Pin / `"⚡ Up Next"` Anti-Interruption Protection:** If a presenter is actively reading or has pinned a card, a newly triggered cue queues politely as an animated `"⚡ Up Next: Security"` chip instead of yanking the current card off screen mid-sentence.
  * **Private Pop-Out Cue HUD (Screen-Share Safe):** Opens inside the **`Document Picture-in-Picture API`** (with a fallback popup window) so sharing the main board or meeting window never leaks private battlecards. Team-shared `cueRules` live in the Yjs CRDT doc; private presenter rules stay strictly in per-user IndexedDB / user-scoped API tables.

**Why incumbents can't easily copy it:** Meeting-bot vendors (Gong, Otter, Fathom) rely on cloud bot architectures with ~\$0.50–\$1.50/hr transcription COGS, visible room participants, and 1.5–3s latency—switching to zero-bot edge triggers cannibalizes their server-side pipeline. Whiteboard incumbents (Miro, FigJam) are built as passive drawing canvases without deterministic edge trigger engines or isolated private presenter storage.

---

### Game-Changer 2: True Rust-First Engine Engineered for Low-End Devices

**What it does:** Delivers desktop-grade fluidity not just on \$3,000 developer laptops, but on the **4 GB Chromebooks, older corporate laptops, thin-client VDI sessions, and budget Android phones** that actually make up large B2B fleets.

* **Single-Source-of-Truth Rust/WASM (`crates/canvas-core`):** Spatial indexing (`rtree.rs` via `rstar`), orthogonal connector routing (`geometry.rs`), label-aware DAG auto-layout (`layout.rs`), workflow math (`workflow.rs`), freehand gesture recognition (`gesture.rs`), BFS analytics/collision solving (`analytics.rs`), ink smoothing (`ink.rs`), offline hybrid search (`search.rs`), camera/Follow-Me math (`camera.rs`), and cue triggering (`cue_engine.rs`) all compile to mandatory WASM in a dedicated Web Worker. Zero duplicated JS fallback paths pretending to be Rust.
* **Incremental Spatial Diffing & Zero-Copy Render Buffer:** Instead of cloning and sorting the entire board on every edit (`O(N log N)`), edits flow through `apply_spatial_diff` (`O(k log n)`). The worker writes a flat **stride-8 `Float32Array`** via `build_render_buffer` and transfers ownership zero-copy (`postMessage(..., [buf.buffer])`) to the main thread.
* **React-Free Canvas2D Loop (`CanvasEngineController`):** Decouples `<canvas>` rendering and `requestAnimationFrame` completely from React state. Redraws happen only when camera/data is dirty or edges/springs are animating—eliminating idle 60 FPS re-render storms (`< 1%` idle CPU budget). Canvas backing-store resizes run strictly inside `ResizeObserver`.
* **Automatic + Manual Low-Power Mode:** Automatically activates (with a dismissible notice) when `navigator.hardwareConcurrency <= 4`, `navigator.deviceMemory <= 4`, or rolling frame time exceeds `20 ms` for 3 seconds:
  * Caps DPR at `1.0` and trims `MAX_MOUNTED_DOM_NODES` from `120` → `40`.
  * Strips expensive `backdrop-blur-*` CSS compositing filters and spring animations.
  * Steps animated connectors down to static or 15 FPS for a locked 30 FPS low-heat, battery-friendly experience.
* **Disciplined Memory Budget:** Targets **`< 150 MB` JS+WASM heap**. This is explicitly why VeloCanvas rejects bundling 150–300 MB in-browser Whisper WASM models (which also require `COOP`/`COEP` headers that break Zoom SDK embeds).

**Why incumbents can't easily copy it:** Miro and FigJam evolved as massive JS/TypeScript/DOM or proprietary WebGL stacks coupled tightly to cloud rendering assumptions. Re-architecting an existing enterprise SaaS monolith onto a zero-copy Rust/WASM worker + React-free Canvas2D loop is a multi-year rewrite, not a sprint feature.

---

### Game-Changer 3: Local-First CRDT + Sovereign Self-Hosted Appliance

**What it does:** Keeps teams productive offline on flights, trains, and flaky hotel Wi-Fi while giving security-sensitive organizations full infrastructure sovereignty.

* **Fine-Grained Nested Yjs CRDTs (v2 Schema):** Nodes store scalar geometry as individual `Y.Map` keys, prose/code fields as nested `Y.Text`, and checklists/columns/comments as nested `Y.Array<Y.Map>`. Simultaneous edits merge cleanly with granular deltas (`upsertedIds`, `removedIds`, `geometryChangedIds`) rather than last-write-wins overwrites.
* **Resilient Offline Continuity:** Persists updates immediately to IndexedDB with serialized background compaction and exact local Yjs Time-Travel snapshots. If a short-lived auth session expires mid-flight, cached boards remain editable and queue CRDT deltas safely for sync upon re-authentication.
* **Zero Third-Party Runtime CDN Leaks:** All core assets—compiled WASM, `pdf.worker.min.mjs`, fonts, and icons—are self-hosted inside the application bundle. No hidden pings to `cdnjs.cloudflare.com` or external telemetry beacons inside air-gapped networks.
* **1-Command Self-Hosted Deployment:**
  * **Milestone 2:** Production **Docker Compose** appliance (`web` + `sync-server` + `postgres` + `minio` + optional `redis` + TLS reverse proxy config).
  * **Milestone 3:** High-availability **Kubernetes Helm Chart** with Prometheus/OpenTelemetry metrics.
* **Sovereign AI & STT:** AI deck generation and transcription are strictly opt-in. Enterprises can point VeloCanvas to **local Ollama** and a **self-hosted Whisper server** inside their own VPC—meeting data never leaves the perimeter.
* **Honest Encryption Posture (No Fake Badges):** VeloCanvas ships **TLS in transit**, **encryption-at-rest** (via Postgres / S3 / MinIO infrastructure), **server-enforced RBAC**, **short-lived one-time WebSocket tickets**, and **magic-byte blob validation** (M1/M2). **True cryptographic client-side End-to-End Encryption (E2EE) is explicitly deferred past M3** so server-side Yjs compaction, RBAC, and media validation work reliably. Zero "E2EE" marketing badges appear anywhere in the UI until real client-side E2EE ships.

**Why incumbents can't easily copy it:** Cloud-only incumbents depend structurally on multi-tenant SaaS databases for their business model, analytics, and plugin ecosystems. Shipping an offline-first CRDT stack plus a clean, zero-CDN, single-command air-gapped appliance requires inverting the entire data plane.

---

### Game-Changer 4: Adaptive Multi-Mode UX (Corporate Clean + Neuro-Inclusive Focus)

**What it does:** Resolves the classic enterprise adoption split—**executives and IT buyers want sober, predictable governance**, while **knowledge workers and neurodivergent employees want distraction-free clarity**—with instant mode switching (`Cmd+Shift+M`):

| Mode | Purpose | Visible Chrome & Behavior |
| :--- | :--- | :--- |
| **Corporate Clean *(Default)*** | Client reviews, leadership readouts, IT/procurement evaluation | Clean B2B interface; hides XP/Quests/SFX/Stress-Test; highlights Share, Permissions, Comments, Export, and Integrations. |
| **Focus / Hyperfocus** | Deep individual execution, neuro-inclusive workflow support | Dims non-focused cards to `opacity: 0.12`, locks onto the active card or task list, runs a Pomodoro sprint timer with completion alert, and optionally exposes a personal WASM XP/streak HUD—zero medical stigma, purely opt-in per user. |
| **Meeting Co-Pilot** | Live discovery, RFC reviews, incident bridges, workshops | Docks the Call Bar + GPU-composited Cue Stage + quick card switcher (`1–9`, `←/→`) alongside the shared canvas. |
| **Low-Power / Lite** | Chromebooks, VDI, long battery days, low-end phones | Independent performance profile composable with any mode above; caps DPR, limits DOM nodes, disables blur/springs. |

**Why incumbents can't easily copy it:** Most B2B tools force a rigid, noisy toolbar on every user, while consumer neurodivergent apps fail IT/CFO procurement because they look like toys. VeloCanvas serves both buyers in one auditable codebase without fragmenting the workspace.

---

### Game-Changer 5: Spatial Data-Flow & Actionable Board Artifacts

**What it does:** Turns static sticky-note canvases into living operational models where numbers, checklists, and engineering artifacts actually stay synchronized.

* **Live Rust DAG Data-Flow (`workflow.rs`):** Connect Checklists, Counters, and scientific Calculators with animated connectors; checking off tasks or changing a discount assumption triggers debounced automatic downstream recalculation via a **sandboxed recursive-descent Rust math parser (zero `eval`)**.
* **Safe Mixed-Media & Code Artifacts:** Embed PDFs (local `pdf.worker.min.mjs`), images, videos (streaming SHA-256 content-addressed blob store), real GFM Markdown (DOMPurify-sanitized), Kanban lists, and `CodeCellNode` blocks that default to safe read/edit/copy snippets (with optional workspace-enabled JS execution strictly inside an opaque-origin `<iframe sandbox="allow-scripts">`, `default-src 'none'`, 1,000 ms timeout).
* **Offline Hybrid Search (`search.rs`):** Instant offline search combining Okapi BM25 and dense local vector similarity (Reciprocal Rank Fusion) across card titles, tags, Markdown, code, Kanban items, and extracted PDF text.
* **2-Way System-of-Record Sync (M3):** Pluggable `IntegrationCardAdapter` connecting spatial boards directly to **Jira**, **Linear**, **GitHub Issues**, and **Slack** (unfurls and `@mention` notifications) so decisions made visually do not die on the whiteboard.

**Why incumbents can't easily copy it:** Standard whiteboards treat arrows as dumb SVG lines between dumb rectangles. Turning connectors into a deterministic, cycle-safe Rust computation graph while maintaining 60 FPS culling on low-end laptops requires deep integration between the CRDT, spatial worker, and layout engine.

---

## 3. Honest Competitive Matrix

No enterprise buyer trusts a matrix where one vendor checks every box. Below is a candid side-by-side comparison across real architectural capabilities—followed by **where incumbents genuinely lead today**.

| Capability | VeloCanvas | Miro | FigJam | Notion | Excalidraw | Gong / Otter / Fathom |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Rust/WASM Spatial Engine + Low-End Mode** | **Yes** (`rstar` + stride-8 zero-copy + Auto Low-Power, `< 150 MB` target) | No (heavy JS/WebGL; lags on large boards/4 GB RAM) | No (better than Miro, still desktop-tuned) | N/A (document DOM) | Light Canvas2D, no R-Tree/DAG engine | N/A (call app) |
| **Live Call Cue Deck (Keyword + Time Triggers)** | **Yes** (`cue_engine.rs` `< 0.1 ms` target, M1+) | No | No | No | No | Post-call focus / limited cloud live cues |
| **Zero-Bot Meeting Integration (Meet/Teams/Zoom)** | **Yes** (M3 Chrome Caption Bridge + Zoom SDK; M1 mic/WebRTC) | No native cue bridge | No | No | No | **No** (typically visible cloud bots) |
| **Screen-Share-Safe Private Cue HUD** | **Yes** (`Document PiP` + isolated private rule store) | No | No | No | No | Separate tab/app only |
| **Local-First Offline CRDT + Queue** | **Yes** (Yjs v2 + IndexedDB + offline auth queue) | No (cloud-dependent) | Limited | Limited | Local single-file / limited sync | No (cloud-only) |
| **Air-Gapped Self-Hosted Appliance (Docker/Helm)** | **Yes** (M2 Docker Compose, M3 Helm; zero CDN leaks) | No (Enterprise SaaS only) | No | No | Basic self-host frontend (minimal enterprise plane) | No (cloud SaaS) |
| **BYOK / Local Ollama & Whisper AI** | **Yes** (strictly opt-in) | No (vendor cloud AI) | No (vendor cloud AI) | No (vendor cloud AI) | No native AI pipeline | No (vendor cloud STT/AI) |
| **Live Connector Data-Flow (Rust DAG)** | **Yes** (Checklists ↔ Counters ↔ Calculators) | No (static diagrams) | No | Databases only (not spatial arrows) | No | No |
| **Neuro-Inclusive Focus Mode (Built-in)** | **Yes** (dimming `0.12` + Pomodoro, Corporate Clean default) | No | No | Manual minimalism | Minimalist UI, no sprint dimming | No |
| **Open-Core License (MIT Core + `ee/`)** | **Yes** | Proprietary | Proprietary | Proprietary | MIT core (+ commercial Plus) | Proprietary |
| **Enterprise Security Roadmap Honesty** | TLS + at-rest + RBAC (M1/M2); **E2EE explicitly post-M3** | SaaS SOC 2 / Enterprise Guard | SaaS Enterprise | SaaS Enterprise | E2EE on Excalidraw+ collab rooms | SaaS SOC 2 / recording compliance |

### Where Incumbents Currently Lead (Honest Assessment)
* **Miro** leads in third-party app marketplace breadth (100+ prebuilt integrations), mature global enterprise procurement/audit certifications (SOC 2, ISO 27001), and massive workshop template libraries.
* **FigJam** leads in native design-system handoff directly into Figma files and polished synchronous multiplayer UX for product design teams already paying for Figma seats.
* **Notion** leads in structured relational databases, long-form company wikis, and mature enterprise knowledge search across tens of thousands of text documents.
* **Excalidraw** leads in ultra-lightweight instant hand-drawn sketching with mature client-side E2EE on its hosted rooms and near-zero learning curve for quick diagrams.
* **Gong / Otter / Fathom** lead in mature CRM revenue intelligence (Salesforce/HubSpot forecasting, deal risk scoring, historical call libraries, and coaching analytics across thousands of recorded calls).

**Where VeloCanvas wins cleanly:** Any team that hits the intersection of **(1) live bot-free call execution**, **(2) slow/low-end hardware performance**, **(3) offline + self-hosted EU/air-gapped control**, or **(4) spatial diagrams fused with live calculations and focus workflows**.

---

## 4. Dedicated Company-Type Playbooks (5 Built-In Workspace Tabs)

VeloCanvas ships 5 curated **Company-Type Tabs** inside the Workspace Hub (`/`) and template switcher—pre-configuring toolbars, starter boards, and AI cue-pack presets for each buyer persona.

---

### Tab 1: Sales & Client-Facing Teams
*Account Executives, Solutions Engineers, Sales Leadership, Customer Success*

* **Core ICP Pain Point:** Reps stumble during live security, pricing, or competitor objections, waste minutes switching between slide decks, PDF battlecards, and Excel calculators, and lose buyer trust when a third-party "AI Notetaker Bot" announces itself in a prospect's Zoom or Meet call.
* **Killer Workflow:**
  1. Paste the prospect's RFP or discovery notes into the **AI Cue Deck Builder** (BYOK or local Ollama) → auto-generates objection battlecards + `CallCueRule[]` triggers.
  2. Rehearse tough moments using the **Dry-Run Simulator**.
  3. On the live call, share the clean **Pricing & ROI Calculator + Mutual Action Plan** board in Corporate Clean mode while keeping objection battlecards in the **Private Pop-Out Cue HUD** (invisible to screen share, isolated per user).
  4. When the prospect says *"SOC 2"*, *"competitor X"*, or *"annual discount"*, Rust `cue_engine.rs` surfaces an `"⚡ Up Next"` chip in `< 0.1 ms`—zero visible bot, zero awkward fumbling.
  5. Adjust seat count or discount on the canvas calculator → downstream contract totals and Mutual Action Plan milestones recalculate live via Rust DAG data-flow.
* **Must-Have Integrations:** Chrome Extension caption bridge (Meet/Teams, M3), Zoom Meeting SDK (M3), Streaming STT / self-hosted Whisper (M1+), Slack notifications (M3), webhooks for CRM logging (M2). *(Note: Deep CRM forecasting remains Gong/Salesforce territory—position VeloCanvas as the live execution canvas, not a full CRM replacement.)*
* **Objection Handling:**
  * *"We already pay for Gong."* → Gong reviews calls *after* you lose them. VeloCanvas equips reps *during* the call with zero visible bot, live pricing math, and screen-share-safe battlecards.
  * *"Will prospects see our internal objection cards?"* → Never. Private presenter rules are stored outside the shared board CRDT, and the Pop-Out Cue HUD opens in a separate OS/Document PiP window.
* **ROI Pitch:** Fewer stalled technical/pricing calls, faster SE/AE ramp via reusable battlecard cue decks, and elimination of ~\$0.50–\$1.50/hr recurring cloud meeting-bot fees when using the caption bridge.
* **Pricing Anchor:** Replace redundant whiteboard seats + separate battlecard/calculator tabs under **Team SaaS** (or **Enterprise** when paired with Zoom SDK/Caption Bridge/SSO).

---

### Tab 2: Software & Architecture Teams
*Staff/Principal Engineers, Platform & SRE Teams, Engineering Managers*

* **Core ICP Pain Point:** Architecture diagrams rot immediately in slow cloud whiteboards, RFC reviews bounce between Miro, GitHub, and Slack without live linkage, and incident war rooms lag precisely when SREs need fast shared clarity on modest laptops or SSH-heavy setups.
* **Killer Workflow:**
  1. Model distributed systems rapidly; hit **Rust Orthogonal Auto-Layout (`layout.rs` / `geometry.rs`)** to untangle spaghetti connectors into crisp, label-aware DAG architecture diagrams.
  2. Embed real GFM Markdown RFC notes, local PDF specs, and **safe read/edit/copy `CodeCellNode` snippets** (zero arbitrary multiplayer JS execution; optional opaque-origin sandboxed iframe only when explicitly enabled).
  3. Run live **RFC Reviews & Incident War Rooms** using Meeting Co-Pilot with time-boxed cue rules (e.g., 10 min topology, 15 min failure modes, 5 min rollback criteria) and built-in P2P/LiveKit huddles.
  4. Sync decision cards and follow-up tickets bi-directionally with **GitHub Issues** and **Linear** (M3).
  5. Switch to **Focus / Hyperfocus Mode** after the meeting to work through assigned architecture tasks without visual noise.
* **Must-Have Integrations:** GitHub Issues & Linear 2-way adapters (M3), Slack unfurls/alerts (M3), OIDC via GitHub / Entra ID / Google (M2), Markdown + offline BM25/vector search (`search.rs`, M1).
* **Objection Handling:**
  * *"We just use Excalidraw or Mermaid."* → Great for quick static sketches. VeloCanvas adds real multiplayer CRDT merging, orthogonal DAG auto-layout, incident call cue timers, embedded PDFs/RFCs, and 2-way issue tracker sync—and stays open-core MIT.
  * *"Is running code cells in a shared room a security hole?"* → No. Default mode is zero-execution syntax display. Optional JS execution runs inside `<iframe sandbox="allow-scripts">` (null origin, no `allow-same-origin`, `default-src 'none'`, 1s timeout).
* **ROI Pitch:** Shorter incident triage and RFC cycles, lower hardware overhead during screen-shares, and reduced architectural drift through live issue links.
* **Pricing Anchor:** Free **Community MIT** for OSS/small squads; **Team SaaS** or **Self-Hosted** for multi-team engineering orgs needing RBAC, Postgres history, and SSO.

---

### Tab 3: Product & Operations Teams
*PMs, Product Ops, Program Managers, RevOps, Chief of Staff*

* **Core ICP Pain Point:** Quarterly/PI planning boards swell to thousands of cards until browser tabs crash on corporate laptops. Weekly ops reviews routinely run over time because agenda framing lives in a separate doc from the live board.
* **Killer Workflow:**
  1. Run large-scale **Quarterly Roadmaps & PI Planning** across hundreds/thousands of dependency cards without lag—backed by the Rust R-Tree and incremental `apply_spatial_diff` + Auto Low-Power Mode.
  2. Wire Checklist cards directly to KPI Counters and capacity Calculators so checking off deliverables updates sprint burn and readiness metrics automatically.
  3. Enable **Meeting Co-Pilot** with **timer-driven agenda cues** (*"Minute 0–10: Blockers"*, *"Minute 10–25: Dependencies"*, *"Minute 25–30: Owners"*) so meetings finish on schedule without awkward policing.
  4. Use **Cross-List Task Mode**, threaded `@mention` comments (M2), and **Time-Travel snapshots** (M1 local, M2 Postgres) to audit what shifted week over week.
* **Must-Have Integrations:** Jira & Linear 2-way adapters (M3), Slack `@mention`/webhook notifications (M2/M3), Google/Microsoft Entra ID OIDC (M2), CSV/JSON exports.
* **Objection Handling:**
  * *"Our ops laptops are locked-down 8 GB or 4 GB corporate machines."* → VeloCanvas explicitly optimizes for this class of hardware with Low-Power auto-detection, React-free Canvas2D rendering, and a `< 150 MB` heap target.
  * *"Isn't Focus Mode just an ADHD gimmick?"* → In Corporate Clean mode, leadership sees standard B2B governance; individual contributors can toggle Focus Mode (`opacity: 0.12` peripheral dimming + Pomodoro) on their own screen without affecting collaborators.
* **ROI Pitch:** Consolidates Miro + standalone timer/agenda tools + ad-hoc spreadsheet calculators while cutting board-load frustration during all-hands planning.
* **Pricing Anchor:** **Team SaaS** per-seat consolidation play against overlapping whiteboard and planning tool spend.

---

### Tab 4: Agencies & Consulting Firms
*Digital Agencies, Management Consultancies, Fractional Execs, Design/Strategy Studios*

* **Core ICP Pain Point:** Sending raw internal working boards to clients exposes messy brainstorming, internal margin calculators, or competitor notes. Paying full guest seats for external workshop stakeholders balloons tool bills, and unreliable conference-room Wi-Fi ruins live executive workshops.
* **Killer Workflow:**
  1. Structure deliverables as **Client Workshop Presentation Frames**—keep internal research and margin calculators in private presenter cards or separate workspaces.
  2. Run polished live readouts in **Corporate Clean** + **Meeting Co-Pilot** mode (agenda cues + Private Pop-Out HUD for partner talking points).
  3. Issue **revocable, expiring, server-signed read-only client share links (`?share=<token>`, M2)** scoped strictly to that single board and its blobs—no client signup friction, no `?mode=view` client-side bypasses.
  4. Collect stakeholder feedback via **threaded comments** and preserve deliverable history through local/server Time-Travel snapshots and offline resilience when traveling to client sites.
* **Must-Have Integrations:** Branded read-only share tokens (M2), webhooks for client comment alerts (M2), Google/MS Entra ID SSO (M2), Slack (M3), local PDF asset embedding (M1).
* **Objection Handling:**
  * *"Can a client flip a URL parameter and edit our board?"* → No. Read-only capability tokens are verified server-side on every WebSocket upgrade and frame; unauthorized mutation frames are dropped and repeat offenders are disconnected (`1008`).
  * *"What happens when client Wi-Fi drops mid-workshop?"* → VeloCanvas stays interactive offline on IndexedDB and merges Yjs CRDT updates automatically when connectivity returns.
* **ROI Pitch:** Eliminates guest-license overhead, protects internal notes/margins from accidental exposure, and gives consultants a private live presentation edge without bot awkwardness.
* **Pricing Anchor:** **Team SaaS** (per internal seat, free scoped external read-only share links) or **Self-Hosted** for consultancies serving regulated client portfolios.

---

### Tab 5: Regulated & Sovereign Enterprises (Finance, Defense, Healthcare, EU Public Sector)
*CISOs, Enterprise Architects, IT Procurement, DPOs, Public-Sector Program Leads*

* **Core ICP Pain Point:** GDPR/data-residency mandates, air-gapped networks, and strict procurement rules forbid sending whiteboards, PDFs, or meeting audio to US multi-tenant SaaS clouds, external CDNs, or third-party AI bots. Yet teams still need modern visual collaboration and fast performance on standardized, locked-down endpoints (including VDI and older laptops).
* **Killer Workflow:**
  1. Deploy the **self-hosted Docker Compose appliance (M2)** or **HA Kubernetes Helm Chart (M3)** completely inside customer-controlled EU or on-prem infrastructure—Postgres + MinIO + Redis + TLS reverse proxy, **zero runtime CDN calls**.
  2. Enforce identity and governance via **OIDC** (M2 core) and **`ee/` SAML 2.0 SSO, SCIM 2.0 provisioning, and SIEM-exportable Audit Logs** (JSON/CEF/webhook, M3).
  3. Enable the **Local-Only AI/STT Policy Badge** routing AI deck building exclusively to **in-VPC Ollama** and remote speech transcription exclusively to a **self-hosted Whisper server** (zero external egress).
  4. Rely on strict security defaults: magic-byte MIME validation on uploads, `X-Content-Type-Options: nosniff` + `Content-Disposition: attachment`, CSP/HSTS headers, `ALLOWED_ORIGINS` WS upgrade checks, and zero-execution default `CodeCellNode`.
* **Must-Have Integrations:** SAML 2.0, SCIM 2.0, SIEM Audit Logs (`ee/`, M3), Kubernetes Helm + Prometheus/OTel (M3), OIDC / Entra ID (M2), MinIO/S3 (M2), Ollama + self-hosted Whisper (M1+).
* **Objection Handling:**
  * *"Do you claim End-to-End Encryption (E2EE)?"* → **No—and we won't fake a badge.** Today we provide full customer-controlled infrastructure sovereignty (TLS, encryption-at-rest, RBAC, single-tenant VPC deployment, zero CDN egress). True cryptographic client-side E2EE is on the post-M3 roadmap so we can support Postgres compaction, server RBAC, and magic-byte upload inspection cleanly first.
  * *"How do we avoid vendor lock-in if we churn?"* → Core client, Rust/WASM engine, CRDT format, and single-node sync server are **MIT open source**. Your data stays in standard PostgreSQL, S3/MinIO, and Yjs/JSON exports inside your own VPC.
* **ROI Pitch:** Passes sovereignty/DPO reviews where US-only SaaS whiteboards get blocked, eliminates uncontrolled shadow-IT bots in sensitive meetings, and extends the useful life of fleet laptops and VDI desktops.
* **Pricing Anchor:** **Enterprise / Self-Hosted `ee/` Annual License** (annual platform fee + seat tiers, reflecting sovereignty, SLA, SAML/SCIM/SIEM, and Helm support).

---

## 5. B2B Pricing & Packaging Ladder

> **Indicative Packaging Model:** Exact GA list prices and volume discounts are finalized at Milestone 2/3 commercial launch. Ranges below serve as B2B anchoring references.

| Tier | License / Milestone | Target Buyer | Included Capabilities | Indicative Anchor |
| :--- | :--- | :--- | :--- | :--- |
| **Community / Local Sandbox** | **MIT Open Source** *(M1)* | Individuals, students, OSS teams, technical evaluators | Unlimited local-first IndexedDB boards, Rust/WASM engine + Low-Power Mode, all 4 Workspace Modes + 5 Company Tabs, Tier-1 Meeting Co-Pilot (local mic/timer, Cue Stage, Dry-Run Simulator, Private Pop-Out HUD), P2P WebRTC huddle, BYOK/Ollama AI, community single-node sync server, JSON export. | **\$0 / Free Forever** |
| **Team SaaS** | **Hosted Commercial** *(M2)* | Startups, agencies, sales/product/eng teams (5–250 seats) | Everything in Community + managed multi-tenant `Org -> Workspace -> Board`, OIDC (Google, Entra ID, GitHub) & Magic-Link, RBAC (`owner` → `viewer`), HA Postgres/S3/Redis sync, revocable `?share=<token>` read-only links, threaded `@mention` comments, webhooks, automatic backups & cloud Time-Travel. | **~\$10–\$16 / seat / month** *(annual; lower than stacked Miro + meeting-copilot seat spend)* |
| **Enterprise / Self-Hosted (`ee/`)** | **Commercial Annual License** *(M2 appliance → M3 `ee/`)* | Regulated enterprises, EU public sector, large engineering & sales orgs | Everything in Team + Docker Compose appliance & **Kubernetes Helm Chart**, **SAML 2.0 SSO**, **SCIM 2.0 provisioning**, **SIEM Audit Logs** (JSON/CEF/webhook), Prometheus/OTel metrics, Zoom Meeting SDK + LiveKit SFU + Chrome Caption Bridge, 2-way Jira/Linear/GitHub/Slack adapters, priority SLA & onboarding. | **Custom Annual Platform Fee** *(seat-banded; indicative starting anchor **\$15k–\$30k/yr** for self-hosted `ee/`)* |

**Open-Core Guarantee:** `apps/web`, `apps/sync-server`, `packages/sync`, and `crates/canvas-core` must compile, pass tests, and run cleanly **with zero dependency on `ee/`**. Community users are never held hostage by closed-source sync formats.

---

## 6. Enterprise Security, Hardware & Procurement FAQ

### 1. Why doesn't VeloCanvas embed Google Meet or MS Teams inside an `<iframe>`?
Google Meet and Microsoft Teams explicitly forbid third-party `<iframe>` embedding via `X-Frame-Options` and CSP `frame-ancestors`. Attempting to work around that would violate platform policies and break in production. Instead, VeloCanvas uses:
* A **Manifest V3 Chrome Extension (M3)** that reads live captions directly from the user's open Meet/Teams tab and bridges transcript chunks locally over `BroadcastChannel`/WebSocket (**zero visible bot, \$0 transcription cost, near-zero RAM**).
* Native **Zoom Meeting SDK (Component View, M3)** for Zoom users.
* Built-in **WebRTC huddles** (P2P in M1, LiveKit SFU in M3) when teams want calls directly inside the board.

### 2. How do you guarantee private sales battlecards never leak during screen sharing?
Two independent architectural boundaries enforce privacy:
1. **Window isolation:** The **Private Pop-Out Cue HUD** opens in a separate `Document Picture-in-Picture` window (with a fallback OS popup window). Sharing the main browser tab or board window never exposes the pop-out HUD. *(Best practice: share the application window or tab rather than the entire desktop monitor.)*
2. **Data isolation:** Shared team `cueRules` live in the board's Yjs CRDT (`doc.getArray("cueRules")`). Private presenter battlecards persist separately in **per-user IndexedDB / user-scoped API tables**, so other board collaborators cannot inspect them in network payloads or board exports.

### 3. What low-end hardware specs does VeloCanvas target?
VeloCanvas is engineered to stay responsive on **4 GB RAM Chromebooks, older dual-/quad-core office laptops, VDI sessions, and budget Android phones** running any modern WASM-capable browser:
* **Heap budget:** `< 150 MB` JS+WASM footprint.
* **Idle CPU budget:** `< 1%` (dirty-driven React-free `rAF` loop).
* **Frame rate:** 60 FPS on standard devices; locked 30 FPS under **Auto Low-Power Mode** (triggered at `hardwareConcurrency <= 4`, `deviceMemory <= 4`, or rolling frame time `> 20 ms` for 3 seconds).
* **Why no in-browser Whisper WASM?** Bundling a 150–300 MB Whisper WASM model blows the Chromebook RAM budget and requires `COOP`/`COEP` headers that break Zoom SDK embeds. Remote STT is routed cleanly via the zero-RAM caption bridge or an optional external/self-hosted Whisper endpoint.

### 4. Is VeloCanvas End-to-End Encrypted (E2EE)?
**Not yet—and we explicitly refuse to display fake E2EE badges.**
In M1/M2, security relies on **TLS in transit**, **encryption-at-rest** (Postgres/MinIO/S3), **server-enforced RBAC**, **short-lived one-time WS tickets**, **origin-checked WebSocket upgrades**, and **customer-controlled self-hosting** (so your infrastructure holds the keys). True cryptographic client-side E2EE is deferred to a post-M3 cycle because it requires redesigning server-side Yjs snapshot compaction, RBAC enforcement, and magic-byte upload inspection.

### 5. How are uploaded files and embedded code snippets secured?
* **Blob Store Security:** Uploaded media (PDF, PNG, JPEG, WebP, MP4, WebM, audio WebM) passes **magic-byte MIME verification** against a strict allowlist, **streaming SHA-256 verification**, and streaming disk/S3 writes (preventing 50 MB RAM buffer spikes). Files are served with `X-Content-Type-Options: nosniff` and `Content-Disposition: attachment; filename="..."`.
* **CodeCell Security:** Default mode is strictly **syntax-highlighted read/edit/copy (zero execution)**—completely eliminating unsandboxed `new Function` multiplayer RCE risk. Optional workspace-enabled JS execution runs solely inside `<iframe sandbox="allow-scripts">` with an opaque null origin, no `allow-same-origin`, CSP `default-src 'none'`, and a `1,000 ms` termination timeout.
* **HTTP & Share Link Hardening:** CSP, HSTS, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `ALLOWED_ORIGINS` WS upgrade checks, per-IP rate limiting with `1008` disconnects on abuse, and server-verified `?share=<token>` capability tokens (legacy `?mode=view` / `?pass=` bypass patterns are eliminated).

### 6. Can VeloCanvas run completely air-gapped with zero external network calls?
**Yes (M2 Docker Compose / M3 Helm).** All runtime assets—WASM modules, `pdf.worker.min.mjs`, fonts, and icons—are self-hosted. AI deck generation and STT are strictly opt-in and configurable to internal **Ollama** and **self-hosted Whisper** endpoints. External SaaS connectors (Jira, Linear, GitHub, Slack) remain disabled unless explicitly configured by an org admin.

### 7. Is VeloCanvas ready to replace our entire tech stack on Day 1?
Treat VeloCanvas as an **additive high-leverage wedge, not a risky rip-and-replace**:
* **Start in M1** with one high-friction workflow—a sales team's live discovery deck, an engineering RFC/incident board, or a quarterly ops review—on local-first or community self-hosted boards.
* **Expand in M2** to multi-tenant workspaces, OIDC, RBAC, revocable client links, and the Docker Compose appliance.
* **Standardize in M3** with `ee/` SAML/SCIM/SIEM, Helm HA deployment, Meet/Teams/Zoom bridges, and 2-way Jira/Linear/GitHub/Slack sync.

---

*For technical architecture and milestone execution plans, see [docs/superpowers/specs/2026-12-27-enterprise-rust-meeting-os-design.md](docs/superpowers/specs/2026-12-27-enterprise-rust-meeting-os-design.md) and [ARCHITECTURE.md](ARCHITECTURE.md).*
