# ADHDboardV1 — Product Pitch, Positioning & Launch Kit

## The One-Liner
**ADHDboardV1** is a Rust-first, 60 FPS infinite whiteboard built for fast, non-linear brains—combining spatial thinking, 1-click Hyperfocus Pomodoro mode, mobile voice capture, and live data-flow workflows in one offline-first workspace.

---

## The Problem
Most productivity apps punish how creative and neurodivergent brains actually work:
- **Document tools (Notion, Docs)** force rigid linear hierarchies before your ideas are ready.
- **Whiteboards (Miro, FigJam)** lag with large boards, lock you behind paywalls, and have clunky mobile experiences when inspiration strikes away from your desk.
- **Task managers** disconnect your to-do list from the visual context of your project.

## The Solution: ADHDboardV1
1. **Zero Friction, Zero Lag (Rust/WASM Core)**: 10,000+ cards cull in `< 0.1ms` via a Rust `rstar` R-Tree and flat `Float32Array` render buffers. Your board never stutters when you're in flow.
2. **Hyperfocus Mode (1-Click Zen)**: Hide every toolbar, dim peripheral noise, and lock onto a single card with a floating 25-minute Pomodoro timer.
3. **Capture Before You Forget (Mobile PWA + Voice)**: Pull out your phone, tap the mic, speak your thought, or sketch a rough box—Rust classifies the shape and syncs it straight onto your desktop board, even offline.
4. **Chaos → Clarity in One Click**: Dump cards anywhere, connect them with arrows, and hit **Rust DAG Auto-Organize** or **Resolve Overlaps** to spring-glide everything into a clean, readable layout.
5. **Live Data-Flow & Mini-Apps**: Connect Checklists to Counters or scientific Rust-parsed Calculators—checking off tasks updates downstream metrics automatically.

---

## Competitive Comparison

| Capability | ADHDboardV1 | Miro / FigJam | Notion | Obsidian Canvas |
| :--- | :--- | :--- | :--- | :--- |
| **Rust/WASM 10k-node Spatial Core** | Yes (`< 0.1ms`) | No (JS/WebGL) | No | No |
| **Local-First & Offline PWA** | Yes (IndexedDB + SW) | No (Cloud-only) | Limited | Local only |
| **Built-in Hyperfocus Pomodoro Mode** | Yes (1-click) | No | No | Plugin |
| **Mobile Voice-to-Card + Shape Sketch** | Yes (Native) | Limited | No | No |
| **Live Arrow Data-Flow & Mini-Apps** | Yes (Rust DAG) | No | Databases only | No |
| **Self-Hostable / Free Forever** | Yes (MIT-ready) | Paid tiers | Paid tiers | Sync paid |

---

## Monetization & Growth Ideas
1. **Open-Core SaaS (Freemium)**:
   - **Free**: Unlimited local boards, offline PWA, self-hosted sync, JSON export.
   - **Pro ($6–$9/mo)**: Hosted zero-sleep sync rooms, cloud media/PDF storage (R2/S3), unlimited cloud Time-Travel history, and custom team domains.
2. **Creator & Student Template Packs ($9–$29 one-time)**:
   - Sell pre-built ADHDboardV1 workspaces (Thesis Planner, Startup Launch OS, Exam Sprint Board, Content Pipeline) as `.json` templates.
3. **B2B / Agency Self-Hosted License**:
   - Dockerized `apps/sync-server` with SSO, room passcodes, and audit checkpoints for privacy-conscious teams.

---

## Ready-to-Post Launch Copy

### Product Hunt / Hacker News (Show HN)
> **Show HN: ADHDboardV1 – A Rust-first 60 FPS infinite whiteboard with Hyperfocus mode, mobile voice capture, and live data-flow arrows**
>
> I built ADHDboardV1 because existing whiteboards felt sluggish on big boards and terrible on mobile. All spatial indexing (R-Tree), DAG auto-layout (aware of arrow labels), freehand shape recognition, collision resolution, and math/data-flow evaluation run in Rust/WASM inside a Web Worker. It syncs via Yjs CRDTs, works offline as a mobile PWA with voice-to-card dictation, and has a 1-click Hyperfocus mode with a Pomodoro timer.

### Reddit (`r/ADHD`, `r/ADHD_Programmers`, `r/rust`)
> I got tired of bouncing between 5 different apps (notes, tasks, whiteboard, Pomodoro timer, calculator) and losing my train of thought, so I built **ADHDboardV1** — a free, local-first infinite whiteboard powered by Rust/WASM.
> - Dump ideas anywhere → 1-click **Rust Auto-Organize** cleans up the mess
> - Hit **Focus** → hides every distraction + starts a 25m Pomodoro bar
> - Open on your phone → **Voice-to-Card** dictation, swipe-to-complete tasks, and a finger sketch pad that turns rough boxes into cards
> - Share live links (or view-only links) with friends for free.

### X / Twitter Thread Opener
> I built an infinite whiteboard in Rust + WebAssembly specifically for ADHD brains.
>
> - 10,000 cards at 60 FPS (`0.09ms` culling)
> - 1-click Hyperfocus Zen mode + Pomodoro
> - Mobile PWA with Voice-to-Card & Rust shape recognition
> - Live arrows that pass numbers between cards
> - 100% local-first & free to self-host
>
> Meet **ADHDboardV1** (open-source repo + free deploy guide inside) 👇
