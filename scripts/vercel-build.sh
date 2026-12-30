#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
cd "${REPO_ROOT}"

export CARGO_HOME="${CARGO_HOME:-${HOME}/.cargo}"
export RUSTUP_HOME="${RUSTUP_HOME:-${HOME}/.rustup}"
export PATH="${CARGO_HOME}/bin:${PATH}"

WASM_PACK_VERSION="${WASM_PACK_VERSION:-0.13.1}"

# 0. Ensure C linker (cc) is available for Rust proc-macro build scripts
if ! command -v cc >/dev/null 2>&1; then
  echo "[vercel-build] C linker (cc) not found; attempting to install gcc..."
  if command -v dnf >/dev/null 2>&1; then
    dnf install -y -q gcc || true
  elif command -v yum >/dev/null 2>&1; then
    yum install -y -q gcc || true
  elif command -v apt-get >/dev/null 2>&1; then
    apt-get update -qq && apt-get install -y -qq build-essential || true
  fi
fi

# 1. Ensure Rust toolchain + wasm32-unknown-unknown target are available
if ! command -v cargo >/dev/null 2>&1; then
  echo "[vercel-build] Installing Rust toolchain (minimal + wasm32-unknown-unknown)..."
  curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs \
    | sh -s -- -y --profile minimal --default-toolchain stable --target wasm32-unknown-unknown
  export PATH="${CARGO_HOME}/bin:${PATH}"
elif command -v rustup >/dev/null 2>&1; then
  if ! rustup target list --installed | grep -q "^wasm32-unknown-unknown$"; then
    echo "[vercel-build] Adding wasm32-unknown-unknown target..."
    rustup target add wasm32-unknown-unknown
  fi
fi

# 2. Ensure wasm-pack is available (prebuilt musl release binary, fast and no sudo required)
if ! command -v wasm-pack >/dev/null 2>&1; then
  echo "[vercel-build] Installing wasm-pack v${WASM_PACK_VERSION}..."
  mkdir -p "${CARGO_HOME}/bin"
  ARCH="$(uname -m)"
  if [ "${ARCH}" = "aarch64" ] || [ "${ARCH}" = "arm64" ]; then
    WASM_PACK_TARGET="aarch64-unknown-linux-musl"
  else
    WASM_PACK_TARGET="x86_64-unknown-linux-musl"
  fi
  WASM_PACK_ARCHIVE="wasm-pack-v${WASM_PACK_VERSION}-${WASM_PACK_TARGET}.tar.gz"
  WASM_PACK_URL="https://github.com/rustwasm/wasm-pack/releases/download/v${WASM_PACK_VERSION}/${WASM_PACK_ARCHIVE}"
  TMP_DIR="$(mktemp -d)"
  trap 'rm -rf "${TMP_DIR}"' EXIT
  if curl --proto '=https' --tlsv1.2 -fsSL "${WASM_PACK_URL}" -o "${TMP_DIR}/${WASM_PACK_ARCHIVE}"; then
    tar -xzf "${TMP_DIR}/${WASM_PACK_ARCHIVE}" -C "${TMP_DIR}"
    mv "${TMP_DIR}/wasm-pack-v${WASM_PACK_VERSION}-${WASM_PACK_TARGET}/wasm-pack" "${CARGO_HOME}/bin/wasm-pack"
    chmod +x "${CARGO_HOME}/bin/wasm-pack"
  else
    echo "[vercel-build] Prebuilt tarball unavailable for ${WASM_PACK_TARGET}; falling back to wasm-pack installer..."
    curl -sSf https://rustwasm.github.io/wasm-pack/installer/init.sh | sh -s -- -f
  fi
  export PATH="${CARGO_HOME}/bin:${PATH}"
fi

# 3. Compile Rust/WASM engine into apps/web/public/wasm/
echo "[vercel-build] Building Rust/WASM canvas-core..."
pnpm run build:wasm
# wasm-pack writes a .gitignore containing '*' inside the output dir; remove it so static asset bundlers include it
rm -f "${REPO_ROOT}/apps/web/public/wasm/.gitignore"

# Verify WASM artifacts exist before Next.js build
if [ ! -f "${REPO_ROOT}/apps/web/public/wasm/canvas_core.js" ] || [ ! -f "${REPO_ROOT}/apps/web/public/wasm/canvas_core_bg.wasm" ]; then
  echo "[vercel-build] ERROR: Expected WASM artifacts missing in apps/web/public/wasm/" >&2
  exit 1
fi

# 4. Copy PDF.js worker and build workspace packages + Next.js web app
echo "[vercel-build] Copying PDF.js worker and building @velocanvas/web..."
pnpm run copy-pdf-worker
pnpm --filter @velocanvas/sync build
pnpm --filter @velocanvas/db build
pnpm --filter @velocanvas/web build
