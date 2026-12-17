# How to Host VeloCanvas for Free & Share Live Rooms with Friends

VeloCanvas has two lightweight parts:

1. **Frontend (`apps/web`)** — Next.js 15 app (canvas, CRDT, IndexedDB offline storage, Task Mode, Cross-Lists, Arrows, Search).

2. **Sync Server (`apps/sync-server`)** — Node.js WebSocket relay + SHA-256 BlobStore for real-time multiplayer cursors, edits, and PDF/video sharing.

Because VeloCanvas is **local-first**, your board works even when the server is sleeping or you are offline — and automatically merges every change with zero conflicts the moment everyone reconnects.

## Quick Comparison of Free Hosting Options

| Option | Cost | Credit Card? | Permanent URL? | Best For | 
| ----- | ----- | ----- | ----- | ----- | 
| **Option A: Vercel + Render** (Recommended) | \$0 / month | No | Yes (`https://your-board.vercel.app`) | Permanent multiplayer board with friends | 
| **Option B: Cloudflare Quick Tunnel** | \$0 | No | Temporary (while PC is on) | Instant 30-second live session from your laptop | 
| **Option C: Vercel Only (Solo / Offline)** | \$0 / month | No | Yes | Personal boards saved in browser IndexedDB | 

## Option A (Recommended): 100% Free Permanent Hosting (Vercel + Render)

This gives you a permanent HTTPS link you can send to friends on WhatsApp, Discord, or Telegram — with live multiplayer cursors, real-time Cross-Lists, Kanban, and Arrows.

### Step 1 — Push VeloCanvas to a GitHub Repository

1. Create a free repository on [GitHub](https://www.google.com/search?q=https%3A%2F%2Fgithub.com%2Fnew) (e.g., `velocanvas`, Public or Private).

2. From inside your local `velocanvas` folder, run:

```
git init
git add .
git commit -m "Initial VeloCanvas v2 board"
git branch -M main
git remote add origin https://github.com/<YOUR_USERNAME>/velocanvas.git
git push -u origin main

```

### Step 2 — Deploy the Sync Server for Free on Render

We included a ready-to-use `render.yaml` Blueprint in the repository root.

1. Go to [Render.com](https://www.google.com/search?q=https%3A%2F%2Frender.com) and sign in with GitHub (no credit card required for the Free tier).

2. Click **New +** -> **Blueprint** (or **Web Service**).

3. Select your `velocanvas` repository.

   * If using **Blueprint**, Render automatically reads `render.yaml` and configures everything.

   * If using **Web Service** manually, set:

     * **Runtime:** Docker

     * **Dockerfile Path:** `apps/sync-server/Dockerfile`

     * **Docker Build Context:** `.` (repository root)

     * **Plan:** Free

     * **Health Check Path:** `/health`

4. Click **Deploy**. Wait \~2–3 minutes until the status turns **Live**.

5. Copy your Render URL — it will look like:
   `https://velocanvas-sync-server.onrender.com`

6. Test it by opening `https://velocanvas-sync-server.onrender.com/health` in your browser. You should see:

   ```
   {"status":"ok","activeRooms":0,"totalConnections":0}
   
   ```

> **Tip (Avoid 30-second cold starts on Render Free):** Render's free tier puts inactive services to sleep after 15 minutes of zero traffic. To keep your sync server warm while you and your friends use it, create a free monitor on [UptimeRobot](https://www.google.com/search?q=https%3A%2F%2Fuptimerobot.com) or [Cron-job.org](https://www.google.com/search?q=https%3A%2F%2Fcron-job.org) that pings `https://velocanvas-sync-server.onrender.com/health` every 10 minutes. Even if it sleeps, VeloCanvas lets you edit offline immediately and syncs automatically as soon as the server wakes up.

### Step 3 — Deploy the Web App for Free on Vercel

1. Go to [Vercel.com](https://www.google.com/search?q=https%3A%2F%2Fvercel.com) and sign in with GitHub.

2. Click **Add New...** -> **Project** and import your `velocanvas` repository.

3. Configure the project settings:

   * **Root Directory:** click **Edit** and select `apps/web`

   * **Framework Preset:** `Next.js` (auto-detected)

   * **Install Command:** `pnpm install` (auto-detected from `pnpm-workspace.yaml`)

   * **Build Command:** `pnpm run build`

4. Open **Environment Variables** and add these two variables (replace with your exact Render domain):

| Name | Value | 
| ----- | ----- | 
| `NEXT_PUBLIC_SYNC_WS_URL` | `wss://velocanvas-sync-server.onrender.com` | 
| `NEXT_PUBLIC_SYNC_HTTP_URL` | `https://velocanvas-sync-server.onrender.com` | 

> **Important:** Use `wss://` (secure WebSocket) for `NEXT_PUBLIC_SYNC_WS_URL` and `https://` for `NEXT_PUBLIC_SYNC_HTTP_URL` — browsers block insecure `ws://` connections from HTTPS pages.

5. Click **Deploy**. In \~2 minutes, Vercel gives you a live link like:
   `https://velocanvas-yourname.vercel.app`

### Step 4 — Share a Room Link with Your Friends

1. Open your live Vercel URL.

2. Enter any room name (for example `weekend-project` or `study-group-2026`) and click **Launch**.

3. Click your name badge in the top-right bar to set your display name (e.g., `Djalel`).

4. Click the **Share** button in the top-right bar — it copies your exact room link:
   `https://velocanvas-yourname.vercel.app/room/weekend-project`

5. Send that link to your friends! Anyone with the link joins the same room instantly, sees live multiplayer cursors, and can add cards, cross off tasks, draw arrows, or drop PDFs together.

> **Room Privacy Tip:** Anyone who knows the room name can join that room. For private friend boards, pick an unguessable room name like `team-alpha-94k2m`.

## Option B: Instant Zero-Deploy Sharing from Your Own PC (Cloudflare Tunnel)

Want to share your board with friends **in 30 seconds** without deploying anything? Run VeloCanvas locally and expose it with a free Cloudflare Quick Tunnel.

### 1. Start VeloCanvas Locally

```
pnpm install
pnpm run dev

```

This starts the web app on `http://localhost:3000` and the sync server on `http://localhost:4444`.

### 2. Install `cloudflared` (Free, No Account Required)

* **Windows (PowerShell):** `winget install --id Cloudflare.cloudflared`

* **macOS:** `brew install cloudflared`

* **Linux:** download from [Cloudflare Tunnel releases](https://www.google.com/search?q=https%3A%2F%2Fgithub.com%2Fcloudflare%2Fcloudflared%2Freleases)

### 3. Open Two Free Tunnels

In Terminal 1 (Sync Server):

```
cloudflared tunnel --url http://localhost:4444

```

Copy the `https://<random-sync>.trycloudflare.com` URL it prints, then set it in `apps/web/.env.local`:

```
NEXT_PUBLIC_SYNC_WS_URL=wss://<random-sync>.trycloudflare.com
NEXT_PUBLIC_SYNC_HTTP_URL=https://<random-sync>.trycloudflare.com

```

Restart `pnpm run dev:web`, then in Terminal 2 (Web App):

```
cloudflared tunnel --url http://localhost:3000

```

Send the `https://<random-web>.trycloudflare.com/room/my-board` link to your friends!

## Troubleshooting

* **Status badge says `Offline` instead of `Live`:**

  * Check that `NEXT_PUBLIC_SYNC_WS_URL` starts with `wss://` (not `ws://` and not `https://`) and has no trailing slash.

  * Visit `https://<your-render-url>/health` — if Render was asleep, wait 20–30 seconds for it to wake up; VeloCanvas reconnects automatically.

* **Rust/WASM engine vs. Worker TS fallback:**

  * On Vercel, if you did not pre-compile `apps/web/src/wasm`, VeloCanvas automatically runs its pure-TypeScript spatial Web Worker (`Worker TS`) with identical features and 60 FPS culling.

  * To enable the compiled Rust/WASM engine on Vercel too, run `pnpm run build:wasm` locally and commit `apps/web/src/wasm/` before pushing.

* **Friends can't see uploaded PDFs/Videos:**

  * Verify `NEXT_PUBLIC_SYNC_HTTP_URL` is set to your `https://` Render URL so binary blobs upload to `/blobs/<sha256>`.