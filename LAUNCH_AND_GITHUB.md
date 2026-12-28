# Launching VeloCanvas Locally & Publishing to GitHub

Follow this guide to run **VeloCanvas** locally (including its mandatory Rust/WASM engine) and work with GitHub Actions CI.

---

## 1. Prerequisites

- **Node.js 22+** (`node -v`)
- **pnpm 9.12+** (`corepack enable && corepack prepare pnpm@9.12.0 --activate`)
- **Git** (`git --version`)
- **Rust toolchain & `wasm-pack` (required for compiling `crates/canvas-core`)**:
  - Install Rust via [rustup.rs](https://rustup.rs)
  - Add WebAssembly target: `rustup target add wasm32-unknown-unknown`
  - Install `wasm-pack`: `cargo install wasm-pack`

> **Note:** VeloCanvas compiles its spatial, camera, layout, routing, workflow, search, and cue-matching engine to mandatory Rust/WASM under `apps/web/public/wasm/`. There is no TypeScript parity fallback.

---

## 2. Run Locally (Windows, macOS, Linux)

### Step A — Install Dependencies
```bash
pnpm install
```

### Step B — Build the Rust/WASM Core
```bash
pnpm build:wasm
```

### Step C — Run Tests & Typechecks
```bash
cargo test --manifest-path crates/canvas-core/Cargo.toml
pnpm test
pnpm typecheck
```

### Step D — Start Web App + Sync Server
```bash
pnpm dev
```
This launches both local services:
- **Web & Mobile PWA**: `http://localhost:3000`
- **Multiplayer WebSocket Sync Server**: `http://localhost:4444` (health check: `http://localhost:4444/health`)

#### Testing on Your Phone on the Same Wi-Fi
1. Find your computer's local IP (e.g., `192.168.1.15`).
2. Open `http://192.168.1.15:3000` on your phone browser and add it to your home screen as an offline PWA.
3. Add that origin to `ALLOWED_ORIGINS` when connecting to the sync server.

---

## 3. Running the Self-Hosted Appliance Locally

To test the full PostgreSQL 16 + MinIO + Caddy + Sync Server + Web stack:

```bash
docker compose up -d
./scripts/backup-appliance.sh --verify
```

To include Redis Pub/Sub for HA fanout testing:
```bash
docker compose --profile ha up -d
```

---

## 4. Publishing to GitHub & CI

1. Push your branch to your GitHub repository:
   ```bash
   git add .
   git commit -m "feat: VeloCanvas core release"
   git push -u origin main
   ```
2. GitHub Actions (`.github/workflows/ci.yml`) validates:
   - Rust unit tests & release WASM compilation (`crates/canvas-core`)
   - TypeScript builds, linting, and Vitest unit/integration tests
   - Core-without-`ee/` open-core isolation check
   - Container build smoke & Helm chart validation (`helm lint` / `helm template`)

---

## 5. Next Steps

- **[HOSTING_FREE.md](./HOSTING_FREE.md)** — Cloud starter (Vercel + Render), Docker Compose appliance, and Kubernetes Helm deployment.
- **[GAME_CHANGERS.md](./GAME_CHANGERS.md)** — Positioning, workspace modes, Live Call Cue Deck, and B2B playbooks.
- **[ARCHITECTURE.md](./ARCHITECTURE.md)** — Full technical architecture.
