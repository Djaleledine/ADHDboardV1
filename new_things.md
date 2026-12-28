# VeloCanvas — New Features & Integrations Catalog (`new_things.md`)

A prioritized, architecture-grounded catalog of **high-ROI features and B2B integrations** you can add to **VeloCanvas** to win enterprise deals, deepen your moat against Miro/FigJam/Notion/Gong, and expand revenue per seat.

> **Scoring Legend**
> - **Impact:** `🔥🔥🔥` Direct deal-closer / revenue multiplier · `🔥🔥` High retention / team expansion · `🔥` Nice-to-have polish
> - **Effort:** `S` (1–3 days) · `M` (1–2 weeks) · `L` (3–6 weeks)
> - **Tier:** `MIT Core` (growth/PLG) · `Team SaaS` (\$14/seat/mo) · `EE / Enterprise` (\$28+/seat or \$15k+/yr self-hosted)

---

## 1. Live Meeting Co-Pilot & AI Superpowers (Your #1 Category Moat)

Your bot-free **Live Call Cue Deck** (`cue_engine.rs` + Animated Cue Stage + Private Pop-Out HUD) is the sharpest differentiator in the entire repo. These additions turn it into an unbeatable revenue engine:

| Feature / Integration | What It Does | Impact | Effort | Tier | Target Segments |
| :--- | :--- | :---: | :---: | :---: | :--- |
| **1.1 Live Hybrid Semantic Intent Trigger** | Keeps Rust `< 0.1 ms` exact/synonym matching for instant cues, *plus* sends a throttled 5–8s rolling transcript window (~100 tokens) to a fast LLM (Gemini Flash / Haiku / local Ollama 3B) to match `CallCueRule.intentPrompt`. Catches paraphrased objections (*"this doesn't fit Q3 budget"* → surfaces `Pricing` battlecard even if *"pricing"* was never said). | 🔥🔥🔥 | M | Team SaaS | Sales, Agencies, Product |
| **1.2 Tauri Desktop Companion (Global System Audio Loopback)** | Lightweight Rust **Tauri** desktop wrapper (`< 15 MB` binary) capturing system audio loopback natively on macOS/Windows/Linux — works across **Zoom desktop, Google Meet, MS Teams, Discord, Slack Huddles, and phone calls** without needing Chrome Extension captions, plus a global `Cmd+Shift+Space` quick-capture hotkey. | 🔥🔥🔥 | L | Team SaaS / EE | All 5 Segments |
| **1.3 Calendar Auto-Prep (Google Calendar, Outlook 365, Cal.com)** | Syncs upcoming meetings; 10 minutes before a call, auto-opens/suggests the linked board, pulls attendee company names/agenda, and offers 1-click **"Generate Pre-Call Cue Deck"** via AI. | 🔥🔥🔥 | M | Team SaaS | Sales, Agencies, Execs |
| **1.4 1-Click Post-Call CRM Push (HubSpot, Salesforce, Pipedrive)** | When a call ends in Meeting Co-Pilot, exports structured call notes, which objection cards fired, and action items straight into a HubSpot Deal or Salesforce Opportunity — turning VeloCanvas into a daily revenue tool. | 🔥🔥🔥 | M | Team SaaS / EE | Sales & RevOps |
| **1.5 Multilingual Real-Time Cue Translation & Bilingual Captions** | Supports French/English/German/Spanish/Arabic trigger normalization in `cue_engine.rs` + live side-by-side caption translation in the Private HUD. Huge advantage for **EU / international sales and consulting firms**. | 🔥🔥 | M | Team SaaS | Sales, Agencies, EU Enterprise |
| **1.6 Live Talk-Time Ratio & Pacing Coach** | Quiet pill inside `CallDock` showing presenter vs. prospect talk ratio (e.g., *"You're at 68% — ask a discovery question"*) and agenda time drift (*"3 min behind Demo milestone"*). Computed locally with zero external bot. | 🔥🔥 | S | Team SaaS | Sales, Consulting |
| **1.7 Pre-Call Account Enrichment** | Paste a prospect's domain or RFP PDF → extracts key tech stack, pain points, and compliance needs, then spawns a pre-wired **Discovery Canvas + Objection Cue Pack** in 15 seconds. | 🔥🔥 | S | Team SaaS | Sales, Agencies |

---

## 2. Killer Importers (Eliminate Switching Friction)

The #1 B2B objection to adopting a new whiteboard is *"we already have 300 boards in Miro / Excalidraw / Notion."* Build these early to make migration a 2-minute pilot:

| Importer | What It Does | Impact | Effort | Tier | Target Segments |
| :--- | :--- | :---: | :---: | :---: | :--- |
| **2.1 Miro Board Importer** | OAuth into Miro REST API (or `.rtb` backup upload) and convert stickies, frames, connectors, text cards, and images directly into nested Yjs CRDT v2 nodes. | 🔥🔥🔥 | M | MIT Core / Team | All 5 Segments |
| **2.2 Excalidraw & tldraw Importer** | Drop an `.excalidraw` or `.tldr` file onto the canvas → imports rectangles, arrows, text, and freehand strokes cleanly. | 🔥🔥 | S | MIT Core | Engineering, Product |
| **2.3 Mermaid / PlantUML / OpenAPI / Terraform → Spatial Canvas** | Paste a Mermaid flowchart, OpenAPI YAML, or Terraform graph → parses nodes & edges and runs Rust `auto_organize_dag` (`layout.rs`) to produce an editable, routed architecture board in `< 10 ms`. | 🔥🔥🔥 | M | MIT Core / Team | Software & Architecture |
| **2.4 Notion / Confluence / Obsidian Markdown Folder Import** | Drop a `.zip` or folder of Markdown docs → creates linked cards with `[[wikilink]]` arrows auto-connected and auto-laid-out by Rust DAG. | 🔥🔥 | S | MIT Core | Product, Engineering, Agencies |
| **2.5 Smart Clipboard Paste** | `Cmd+V` a screenshot → uploads straight to authenticated Blob Store as an Image Node; `Cmd+V` a GitHub PR, Linear issue, Jira ticket, Figma frame, or Loom URL → creates a rich live card instead of ugly raw text. | 🔥🔥🔥 | S | MIT Core | All 5 Segments |

---

## 3. High-Value B2B Integrations (By Company Type Tab)

### A. Software & Architecture Teams
- **GitHub / GitLab Deep Sync:** Live PR status badges (Draft / Review / CI Green / Merged), linked commit cards, and **"Export RFC Frame → GitHub Issue / PR Comment"** with clean SVG diagram snapshot.
- **Datadog / PagerDuty / Grafana / Sentry Incident Cards:** Drop an alert URL onto an **Incident War Room** board → displays live alert status, severity, owner, and timeline markers synced with `CallClock` during outage bridges.
- **Cloud & DevOps Diagram Packs:** Built-in SVG icon stencils for AWS, GCP, Azure, Kubernetes, Docker, Postgres, Redis, and Kafka (bundled locally for offline/air-gapped use).
- **VS Code / JetBrains Extension:** Jump directly from a `CodeCellNode` or Architecture card to the exact file/line in the IDE (`vscode://` URI handler + workspace bridge).

### B. Sales & Client-Facing Teams
- **HubSpot & Salesforce Bi-Directional Deal Cards:** Live deal value, stage, close date, and decision-maker cards on the canvas; checking off a Mutual Action Plan milestone updates the CRM stage.
- **Stripe / CPQ Live Pricing Calculator:** Connect a **Checklist** of selected features/seats via Rust Data-Flow arrows to a **Calculator** card that computes ARR, multi-year discounts, and exports a clean quote summary.
- **DocuSign / PandaDoc Status Card:** Track proposal signature status right inside the client's Mutual Action Plan board.

### C. Product & Operations Teams
- **Figma Live Frame Embed & Design Review Sync:** Embed live Figma prototypes/frames alongside engineering specs, user research stickies, and Jira/Linear delivery tickets.
- **Google Sheets / Airtable / CSV Live Metric Feeds:** Bind a table or KPI counter card to a spreadsheet range so Rust Data-Flow arrows recompute roadmap capacity or ROI automatically.
- **Loom / Async Video Walkthrough Sync:** Drop a Loom link into `VideoNode` with clickable timestamp bookmarks pinned to specific board frames.

### D. Agencies & Consulting Firms
- **White-Label Custom Domains & Client Branding (`boards.agency.com`):** Custom logo, accent palette, and clean read-only client portal headers on `?share=<token>` links.
- **Client Sign-Off / Approval Stamps:** Cryptographically timestamped **"Client Approved"** badge on Presentation Frames (logged to Postgres audit table) so agencies have proof of scope sign-off.
- **Zapier / Make / n8n Native Connector:** Trigger external workflows when a card moves to `Approved`, a `@mention` fires, or a call ends (`WebhookDispatcher` already built!).

### E. Regulated & Sovereign Enterprises (EU, Finance, Defense, Healthcare)
- **Keycloak / Authentik / Okta / Microsoft Entra ID Pre-Built SSO Recipes:** Drop-in configuration guides + Helm values for zero-friction European/enterprise IdP onboarding.
- **Splunk / Datadog SIEM / Elastic / Microsoft Sentinel Connectors:** Native shipping of `ee/enterprise/src/audit.ts` CEF/JSONL audit logs with dead-letter retry.
- **Local Model Suite Bundle (Ollama + Faster-Whisper Compose Profile):** Optional `--profile local-ai` in `docker-compose.yml` spinning up local Ollama + Faster-Whisper sidecars so **zero bytes ever leave the customer's VPC**.

---

## 4. Collaborative Workshop & Canvas Ergonomics (Miro / FigJam Parity)

| Feature | Why It Matters | Impact | Effort | Tier |
| :--- | :--- | :---: | :---: | :---: |
| **4.1 Pure-Canvas2D Static Stickies & Shapes + Single Edit Overlay** | Renders unselected stickies/shapes directly from Rust's stride-8 buffer onto Canvas2D and mounts a DOM `<textarea>` ONLY on the 1 actively edited card — cuts DOM nodes by **90%+** on low-end 4 GB Chromebooks! | 🔥🔥🔥 | M | MIT Core |
| **4.2 Interactive Workshop Toolkit (Dot Voting, Shared Timer, Laser Pointer, Reactions)** | Essential for product retros and agency workshops: anonymous dot voting with reveal, synced room countdown timer, fading laser pointer over Yjs Awareness (zero CRDT bloat), and **"Bring Everyone to Me"** broadcast camera jump. | 🔥🔥🔥 | M | MIT Core / Team |
| **4.3 Flowchart Shapes, Swimlanes, Smart Tables & Mind-Map Hotkeys** | Add diamond/cylinder/pill shapes, drag-snap swimlane containers, lightweight grid tables, and `Tab` (child node) / `Enter` (sibling node) rapid mind-map creation with live Rust DAG spacing. | 🔥🔥 | M | MIT Core |
| **4.4 Visual Time-Travel Diff Overlay** | Compare any two binary Yjs checkpoints and highlight added (green), moved (blue with ghost trail), and deleted (red) cards directly on the canvas before clicking Restore. | 🔥🔥 | M | Team SaaS |
| **4.5 Multi-Page PDF & PowerPoint (`.pptx`) Slide Deck Export** | Turn ordered Presentation Frames into an executive-ready `.pdf` or `.pptx` deck in 1 click — huge for consultants and leadership reviews. | 🔥🔥 | M | Team SaaS |
| **4.6 Image Node & Annotated Screenshot Markup** | Dedicated first-class Image Card (drag-drop / clipboard paste → authenticated Blob Store) with pinned comment markers and arrow anchors directly on top of UI screenshots. | 🔥🔥🔥 | S | MIT Core |

---

## 5. Neuro-Inclusive Focus & Low-End Device Polish (Zero Stigma)

Keep **Corporate Clean** as the default B2B skin while making **Focus Mode** genuinely best-in-class for deep work:

- **5.1 Offline Procedural Focus Soundscapes:** Zero-asset Web Audio API generator for **brown noise, pink noise, soft rain, and subtle binaural pulse** — works 100% offline with `< 1%` CPU and zero copyrighted MP3 bloat.
- **5.2 Visual Time-Blindness Ring & Gentle Transition Nudges:** Optional subtle viewport-edge progress bar during Pomodoro sprints or meetings so users *feel* time passing without jarring alarms.
- **5.3 60-Second Voice Brain-Dump → Auto-Structured Cluster:** Hold Spacebar / tap Mic, ramble for 60 seconds → AI splits into distinct stickies/tasks/risks, links dependencies, and runs Rust `auto_organize_dag` to spring chaos into order.
- **5.4 Ultra-Lite Mobile Reader / Capture App (PWA Shortcut Actions):** Android/iOS home-screen quick shortcuts (*"Voice Note to Board"*, *"Snap Whiteboard Photo → OCR Cards"*, *"Review Today's Cue Deck"*) that sync offline over IndexedDB.

---

## 6. Enterprise Monetization, Trust & Platform Unlockers

These are the **must-build infrastructure features** that convert free trials into paid annual contracts:

| Feature | What It Unlocks | Impact | Effort | Tier |
| :--- | :--- | :---: | :---: | :---: |
| **6.1 Frontend Auth, Org Dashboard & Admin Console (`/login`, `/dashboard`, `/settings`)** | Wires UI screens onto all 23 existing `/api/*` routes (OIDC/Magic-Link login, Org/Workspace/Folder switcher, RBAC member table, Share Link revocation table, Integrations & Webhook logs, `ee/` SAML/SCIM/Audit panel). **Highest immediate unlock.** | 🔥🔥🔥 | M | MIT Core / Team / EE |
| **6.2 Stripe Self-Serve Billing, Seat Metering & Plan Gates** | Automated Team SaaS checkout (\$14/seat/mo), seat proration, customer billing portal, usage quotas (boards, blob GB, AI credits), and `ee/` annual license-key self-service. | 🔥🔥🔥 | M | SaaS / EE |
| **6.3 True Per-Room E2EE + Customer-Managed Keys (CMK/KMS)** | Zero-knowledge client-side AES-256-GCM encryption of Yjs updates and blobs with wrapped per-room keys rotated on member revocation (AWS KMS / HashiCorp Vault / EU HSM). Unlock defense, banking, and healthcare RFPs. | 🔥🔥🔥 | L | EE / Enterprise |
| **6.4 Expiring Guest Share Links with Email OTP & DLP Watermarks** | Require a 1-time email code to view sensitive client boards, optionally overlay dynamic viewer email + timestamp diagonal watermarks, and disable export/copy for guests. | 🔥🔥 | M | EE / Enterprise |
| **6.5 Rust Sync Server (`axum` + `yrs`)** | Optional Phase 4 rewrite of `apps/sync-server` in pure Rust (`yrs` is wire-compatible with Yjs!) → single `< 20 MB` static binary, 5–10× lower RAM per room, ultra-fast cold starts for sovereign self-hosting. | 🔥🔥 | L | MIT Core / EE |
| **6.6 Public Mini-App & Custom Card Plugin SDK** | Sandboxed Worker/iframe SDK + manifest API so enterprise customers and third-party developers can build custom internal board cards (e.g., SAP lookup card, internal deploy trigger, custom KPI widget). | 🔥🔥 | L | Team / EE |
| **6.7 SOC 2 / ISO 27001 Trust Center & Automated Evidence Export** | 1-click admin export of quarterly RBAC access reviews, active share links, SCIM deprovisioning logs, and tamper-evident SIEM checksums for enterprise procurement questionnaires. | 🔥🔥 | M | EE / Enterprise |

---

## 7. Recommended Top-10 Build Order (Maximum Commercial ROI First)

If your goal is to **start signing paying companies within 60 days**, build in this exact order (right after fixing the P0/P1 items in `AUDIT_V2.md`):

1. **`/login`, `/dashboard` & `/settings` Frontend UI** *(6.1)* — Turns your 23 existing API routes into a usable multi-tenant SaaS product.
2. **Smart Clipboard Paste + First-Class Image Node** *(2.5 + 4.6)* — Every team pastes screenshots and URLs within 30 seconds of trying a whiteboard.
3. **Live Hybrid Semantic Intent Cue Trigger** *(1.1)* — Makes the Live Call Cue Deck feel like magic on real client calls even when prospects paraphrase.
4. **Stripe Billing & Seat Metering** *(6.2)* — Lets design partners swipe a corporate card immediately.
5. **Workshop Toolkit (Dot Voting + Laser Pointer + Shared Timer + Bring Everyone to Me)** *(4.2)* — Wins team-wide adoption in retros and client workshops.
6. **Mermaid / Excalidraw / Miro Importers** *(2.1 + 2.2 + 2.3)* — Removes the #1 switching objection.
7. **Calendar Auto-Prep + Post-Call HubSpot/Salesforce/Linear Push** *(1.3 + 1.4)* — Locks VeloCanvas into daily sales & engineering workflows.
8. **Pure-Canvas2D Static Stickies + Single Active-Edit Overlay** *(4.1)* — Makes 4 GB Chromebook performance genuinely unmatched in the market.
9. **Tauri Lightweight Desktop App with System Audio Loopback** *(1.2)* — Eliminates Chrome Extension friction for Zoom/Meet/Teams/Slack calls.
10. **True Per-Room E2EE + DLP Watermarks** *(6.3 + 6.4)* — Unlocks high-ACV (\$50k–\$150k/yr) regulated/sovereign enterprise contracts.
