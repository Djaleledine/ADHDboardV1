# Launching ADHDboardV1 Locally & Publishing to GitHub

Follow this step-by-step guide to run **ADHDboardV1** on your machine and publish it cleanly to GitHub with automated Rust/WASM CI.

---

## 1. Prerequisites
- **Node.js 20+** (`node -v`)
- **pnpm** (`npm install -g pnpm`)
- **Git** (`git --version`)
- **Optional (for native Rust/WASM speed)**:
  - Rust toolchain via [rustup.rs](https://rustup.rs)
  - `wasm-pack`: `cargo install wasm-pack`
  - WebAssembly target: `rustup target add wasm32-unknown-unknown`

> **Note:** ADHDboardV1 works out-of-the-box even if you skip Rust/WASM compilation—the worker automatically runs the 1:1 TypeScript parity engine (`rust-parity.ts`) until `apps/web/src/wasm/` is built.

---

## 2. Run Locally (Windows, macOS, Linux)

### Step A — Unzip & Install Dependencies
```bash
cd ADHDboardV1
pnpm install
```

### Step B — Build Rust/WASM Core (Recommended)
```bash
pnpm build:wasm
```
*(Skip this step if you don't have Rust installed yet—you can compile it anytime later.)*

### Step C — Verify Everything Passes
```bash
node scripts/verify-core.mjs
```
You should see `=== ALL ADHDBOARDV1 CHECKS PASSED ===`.

### Step D — Start the App + Live Sync Server
```bash
pnpm dev
```
This launches both services concurrently:
- **Web & Mobile App**: `http://localhost:3000`
- **Multiplayer WebSocket Sync Server**: `http://localhost:4444` (health check: `http://localhost:4444/health`)

#### Testing on Your Phone on the Same Wi-Fi
1. Find your computer's local IP (`ipconfig` on Windows, `ifconfig` on macOS/Linux — e.g., `192.168.1.15`).
2. Open `http://192.168.1.15:3000` on your phone browser.
3. Tap **Add to Home Screen** to install ADHDboardV1 as a standalone offline PWA.

---

## 3. Push ADHDboardV1 to GitHub

### Step A — Create a New Empty Repository on GitHub
1. Go to [github.com/new](https://github.com/new).
2. Name it **`ADHDboardV1`** (leave "Add a README" and ".gitignore" unchecked since this project already includes them).
3. Copy your repository URL (e.g., `https://github.com/<your-username>/ADHDboardV1.git`).

### Step B — Initialize Git & Push
Run these commands inside your `ADHDboardV1` folder:
```bash
git init
git branch -M main
git add .
git commit -m "feat: initial release of ADHDboardV1 (Rust-first infinite whiteboard)"
git remote add origin https://github.com/<your-username>/ADHDboardV1.git
git push -u origin main
```

### Step C — Watch GitHub Actions Build Your Rust/WASM Automatically
As soon as you push, open the **Actions** tab on GitHub. `.github/workflows/ci.yml` will automatically:
1. Install Rust + `wasm32-unknown-unknown` + `wasm-pack`
2. Run `cargo test` on all 11 Rust files in `crates/canvas-core`
3. Compile the release WebAssembly bundle
4. Run `node scripts/verify-core.mjs` and TypeScript checks

---

## 4. Go Live for Free & Share With Friends
Once your repo is on GitHub, follow **`HOSTING_FREE.md`** to connect it to **Vercel** (frontend) + **Render** (free WebSocket sync server) in under 5 minutes.
