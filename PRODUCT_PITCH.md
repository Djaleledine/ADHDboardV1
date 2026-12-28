# VeloCanvas — Product Pitch & Positioning

## The One-Liner
**VeloCanvas** is an open-core, local-first infinite canvas powered by a **mandatory Rust/WASM engine**, **switchable workspace modes** (Corporate, Focus/ADHD Mode, and Meeting), **5 company-type presets**, and a **bot-free Live Call Cue Deck**—designed to stay smooth on modest corporate laptops and self-host cleanly in your own infrastructure.

> For milestone-by-milestone transparency and competitive playbooks, see **[GAME_CHANGERS.md](./GAME_CHANGERS.md)**.

---

## The Problem
Modern teams split spatial thinking, live calls, and execution across fragmented tools:
- **Linear document apps** force rigid hierarchies before ideas and architecture diagrams are ready.
- **Heavy browser whiteboards** struggle on 4 GB Chromebooks, older laptops, and VDI sessions when boards grow.
- **AI meeting-notetaker bots** introduce visible third-party participants, legal pushback, and multi-second cloud trigger delays.
- **Cloud-only SaaS platforms** complicate data residency and sovereignty requirements for regulated European and enterprise teams.

## The VeloCanvas Approach
1. **Rust/WASM Core Built for Modest Hardware**: R-Tree spatial indexing (`rstar`), incremental diffs, zero-copy stride-8 render buffers, DAG layout, routing, hybrid search, and cue matching execute in compiled Rust/WASM inside a Web Worker. Automatic **Low-Power Mode** caps DPR and DOM mounts when constrained hardware is detected.
2. **Respectful Focus / ADHD Mode Toggle**: Switch between **Corporate**, **Focus**, and **Meeting** modes in one click. Focus Mode hides peripheral noise, dims non-active cards, and pairs cleanly with a Pomodoro sprint timer—without consumer gimmicks or stigma.
3. **Bot-Free Live Call Cue Deck**: Deterministic Rust/WASM keyword, synonym, and timer triggers surface relevant cards and private battlecards (inside a screen-share-safe Document Picture-in-Picture HUD) right during live calls—with a lightweight MV3 Chrome Extension reading Google Meet and MS Teams live captions.
4. **5 Company-Type Tabs**: Out-of-the-box templates, toolbar defaults, and cue packs tailored for **Sales**, **Engineering**, **Product Ops**, **Agencies**, and **Regulated Enterprise**.
5. **Local-First & Sovereign Self-Hosting**: Nested Yjs CRDT v2 + IndexedDB keeps boards editable offline. Deploy on your own infrastructure with a single `docker compose up -d` appliance (Caddy/Nginx, PostgreSQL 16, MinIO, optional Redis HA) or Kubernetes Helm chart.

---

## Honest Scope & Transparency
- **Open-Core Model**: MIT-licensed core (`apps/web`, `apps/sync-server`, `apps/caption-extension`, `packages/sync`, `packages/db`, `crates/canvas-core`). Optional commercial `ee/enterprise/` package for offline-licensed SAML 2.0, SCIM 2.0, and SIEM Audit Logs (JSONL / ArcSight CEF).
- **Performance Figures**: Latency, memory (`< 150 MB` JS+WASM heap), and idle CPU (`< 1%`) values are architectural design budgets measured by repository benchmarks—not unverified third-party claims.
- **Security Posture**: True client-side cryptographic E2EE is deferred (not claimed). No SOC 2 or ISO 27001 certification is claimed prior to independent audit.

---

## Packaging Concepts
1. **Community / Self-Hosted Core (MIT, Free)**: Unlimited local boards, offline PWA, Rust/WASM engine, community sync server, single-node Docker deployment.
2. **Team SaaS / Managed Self-Hosted**: Multi-tenant `Org -> Workspace -> Board`, OIDC/Magic-Link auth, RBAC, Postgres + S3/R2/MinIO storage, Redis HA sync, threaded comments, webhooks, and 2-way integrations.
3. **Enterprise (`ee/enterprise/`)**: Commercial license enabling SAML 2.0 SSO, SCIM 2.0 provisioning with live WebSocket revocation, SIEM Audit Logs (JSONL, CEF, signed webhooks), and Kubernetes Helm HA support.

---

## Launch Summary Copy

### Show HN / Technical Community
> **Show HN: VeloCanvas – An open-core Rust/WASM infinite canvas with workspace modes, Focus Mode, and a bot-free Live Call Cue Deck**
>
> VeloCanvas (evolved from the ADHDboardV1 prototype) runs spatial R-Tree indexing, incremental render buffers, DAG layout, routing, hybrid BM25+vector search, workflow math, and meeting cue matching in Rust/WASM inside a Web Worker, paired with a React-free Canvas2D loop and Low-Power Mode for modest hardware. Collaboration runs on nested Yjs CRDT v2 with IndexedDB offline queuing, hardened WebSocket tickets, self-hostable Docker Compose + Helm configs, and an isolated MIT core / commercial `ee/` boundary.
