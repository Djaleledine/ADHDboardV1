#!/usr/bin/env bash
set -euo pipefail

# VeloCanvas Self-Hosted Appliance Backup Script
# Usage:
#   ./scripts/backup-appliance.sh [--output <dir>] [--verify]
#
# Creates:
#   <output>/postgres.dump    (PostgreSQL custom-format dump via pg_dump -Fc)
#   <output>/minio/           (Snapshot of MinIO object storage bucket data)
#   <output>/manifest.sha256  (SHA-256 integrity manifest)

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
COMPOSE_FILE="${COMPOSE_FILE:-${REPO_ROOT}/docker-compose.yml}"

OUTPUT_DIR="${REPO_ROOT}/backups/velocanvas-$(date -u +%Y%m%dT%H%M%SZ)"
VERIFY=false

while [[ $# -gt 0 ]]; do
  case "$1" in
    --output)
      if [[ $# -lt 2 ]]; then
        echo "Error: --output requires a directory path" >&2
        exit 1
      fi
      OUTPUT_DIR="$2"
      shift 2
      ;;
    --verify)
      VERIFY=true
      shift
      ;;
    -h|--help)
      sed -n '3,12p' "$0"
      exit 0
      ;;
    *)
      echo "Error: unknown argument '$1'" >&2
      exit 1
      ;;
  esac
done

POSTGRES_USER="${POSTGRES_USER:-velocanvas}"
POSTGRES_DB="${POSTGRES_DB:-velocanvas}"
S3_BUCKET="${S3_BUCKET:-velocanvas-blobs}"

mkdir -p "${OUTPUT_DIR}/minio"

echo "[backup] Writing VeloCanvas backup to ${OUTPUT_DIR}"

if [[ -n "${DATABASE_URL:-}" ]] && command -v pg_dump >/dev/null 2>&1; then
  echo "[backup] Running pg_dump via DATABASE_URL..."
  pg_dump -Fc "${DATABASE_URL}" > "${OUTPUT_DIR}/postgres.dump"
else
  echo "[backup] Running pg_dump via docker compose postgres service..."
  docker compose -f "${COMPOSE_FILE}" exec -T postgres \
    pg_dump -U "${POSTGRES_USER}" -d "${POSTGRES_DB}" -Fc > "${OUTPUT_DIR}/postgres.dump"
fi

if command -v mc >/dev/null 2>&1 && [[ -n "${MINIO_MC_ALIAS:-}" ]]; then
  echo "[backup] Mirroring MinIO bucket via mc (${MINIO_MC_ALIAS}/${S3_BUCKET})..."
  mc mirror --overwrite "${MINIO_MC_ALIAS}/${S3_BUCKET}" "${OUTPUT_DIR}/minio/${S3_BUCKET}"
else
  echo "[backup] Archiving MinIO data directory via docker compose minio service..."
  docker compose -f "${COMPOSE_FILE}" exec -T minio \
    tar -C /data -cf - "${S3_BUCKET}" | tar -C "${OUTPUT_DIR}/minio" -xf -
fi

echo "[backup] Generating SHA-256 manifest..."
(
  cd "${OUTPUT_DIR}"
  find postgres.dump minio -type f | sort | xargs sha256sum > manifest.sha256
)

if [[ "${VERIFY}" == "true" ]]; then
  echo "[verify] Checking SHA-256 checksums..."
  (
    cd "${OUTPUT_DIR}"
    sha256sum -c manifest.sha256
  )

  echo "[verify] Validating PostgreSQL dump archive..."
  if command -v pg_restore >/dev/null 2>&1; then
    pg_restore --list "${OUTPUT_DIR}/postgres.dump" >/dev/null
  else
    docker compose -f "${COMPOSE_FILE}" exec -T postgres \
      pg_restore --list < "${OUTPUT_DIR}/postgres.dump" >/dev/null
  fi
  echo "[verify] Backup verification succeeded."
fi

echo "[backup] Complete: ${OUTPUT_DIR}"
