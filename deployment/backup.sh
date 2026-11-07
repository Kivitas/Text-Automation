#!/usr/bin/env bash
# ==============================================================================
# Vibe Copilot - Encrypted Volume Backup Script
# ==============================================================================
# Performs encrypted, atomic backups of Vibe Copilot persistent volumes.
#
# Target:
#   - Default: vibe_data Docker volume (SQLite db, config, local JSON fallback)
#   - SENSITIVITY NOTICE: By default, the `browser-profile` volume (containing
#     live Instagram & WhatsApp session cookies, IndexedDB, and active logins)
#     is STRICTLY EXCLUDED to protect social credentials from off-box leaks.
#     To include it, explicitly pass `--include-browser-profile`.
#
# Encryption:
#   - age (preferred modern encryption, using AGE_RECIPIENT or AGE_PASSPHRASE)
#   - gpg (symmetric AES-256 or asymmetric recipient key)
#
# Usage:
#   ./backup.sh [OPTIONS]
#
# Options:
#   -n, --dry-run                 Simulate backup without creating files or running containers
#   -o, --output-dir <DIR>        Local backup storage directory (default: /var/backups/vibe)
#   -r, --retention-days <DAYS>   Days to keep local backup files (default: 14)
#   --include-browser-profile     Include browser-profile volume in backup (HIGH SECURITY RISK)
#   --rclone-target <REMOTE:PATH> Sync backup to remote storage (e.g. b2:my-bucket/vibe)
#   -h, --help                    Show this help message
# ==============================================================================

set -euo pipefail

DRY_RUN=false
OUTPUT_DIR="${VIBE_BACKUP_DIR:-/var/backups/vibe}"
RETENTION_DAYS="${VIBE_BACKUP_RETENTION:-14}"
INCLUDE_BROWSER_PROFILE=false
RCLONE_TARGET="${RCLONE_REMOTE:-}"

log_info() {
  printf "\033[1;32m[INFO]\033[0m %s\n" "$*"
}

log_warn() {
  printf "\033[1;33m[WARN]\033[0m %s\n" "$*"
}

log_error() {
  printf "\033[1;31m[ERROR]\033[0m %s\n" "$*" >&2
}

run_cmd() {
  if [ "$DRY_RUN" = true ]; then
    printf "\033[1;34m[DRY-RUN]\033[0m %s\n" "$*"
  else
    "$@"
  fi
}

show_help() {
  cat << 'EOF'
Usage: ./backup.sh [OPTIONS]

Options:
  -n, --dry-run                 Simulate backup without creating files
  -o, --output-dir <DIR>        Local backup directory (default: /var/backups/vibe)
  -r, --retention-days <DAYS>   Days to retain local backups (default: 14)
  --include-browser-profile     Include live Instagram/WhatsApp browser sessions (HIGH RISK)
  --rclone-target <REMOTE:PATH> Sync encrypted backup to rclone remote
  -h, --help                    Show this help message
EOF
}

# Parse command line flags
while [[ $# -gt 0 ]]; do
  case "$1" in
    -n|--dry-run)
      DRY_RUN=true
      shift
      ;;
    -o|--output-dir)
      OUTPUT_DIR="$2"
      shift 2
      ;;
    -r|--retention-days)
      RETENTION_DAYS="$2"
      shift 2
      ;;
    --include-browser-profile)
      INCLUDE_BROWSER_PROFILE=true
      shift
      ;;
    --rclone-target)
      RCLONE_TARGET="$2"
      shift 2
      ;;
    -h|--help)
      show_help
      exit 0
      ;;
    *)
      log_error "Unknown argument: $1"
      show_help
      exit 1
      ;;
  esac
done

# Check dependencies
CRYPTO_TOOL=""
if command -v age &>/dev/null; then
  CRYPTO_TOOL="age"
elif command -v gpg &>/dev/null; then
  CRYPTO_TOOL="gpg"
else
  log_error "Neither 'age' nor 'gpg' was found on PATH. Install 'age' or 'gpg' to enable encrypted backups."
  exit 1
fi

TIMESTAMP="$(date -u +"%Y%m%d_%H%M%SZ")"
BACKUP_BASENAME="vibe_backup_${TIMESTAMP}"
RUN_TEMP_DIR="$(mktemp -d -t vibe-backup-XXXXXX)"

cleanup() {
  rm -rf "$RUN_TEMP_DIR"
}
trap cleanup EXIT

log_info "=========================================================================="
log_info "  Starting Vibe Copilot Volume Backup"
log_info "=========================================================================="
log_info "Timestamp:      ${TIMESTAMP}"
log_info "Encryption:     ${CRYPTO_TOOL}"
log_info "Target Volume:  vibe_data"

if [ "$INCLUDE_BROWSER_PROFILE" = true ]; then
  log_warn "SECURITY WARNING: You specified --include-browser-profile."
  log_warn "This backup will contain active Instagram and WhatsApp authentication sessions!"
else
  log_info "Browser Profile: EXCLUDED (Default secure posture; protects social tokens)"
fi

if [ "$DRY_RUN" = true ]; then
  log_warn "DRY-RUN mode active. Simulating operations..."
fi

# Ensure output directory exists
if [ "$DRY_RUN" = false ]; then
  mkdir -p "$OUTPUT_DIR"
  chmod 700 "$OUTPUT_DIR"
fi

# Verify Docker volume exists
VOLUME_NAME="vibe_data"
if command -v docker &>/dev/null && [ "$DRY_RUN" = false ]; then
  if ! docker volume inspect "$VOLUME_NAME" &>/dev/null; then
    log_warn "Docker volume '${VOLUME_NAME}' not found. Checking for local './data' directory..."
    REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
    if [ -d "${REPO_ROOT}/data" ]; then
      VOLUME_NAME="${REPO_ROOT}/data"
    else
      log_error "No '${VOLUME_NAME}' volume or data directory found."
      exit 1
    fi
  fi
fi

RAW_TAR="${RUN_TEMP_DIR}/${BACKUP_BASENAME}.tar.gz"

log_info "Creating atomic snapshot of '${VOLUME_NAME}'..."
if [ "$DRY_RUN" = false ]; then
  # Use ephemeral container with volume mounted read-only (:ro) to ensure consistency
  if docker volume inspect "$VOLUME_NAME" &>/dev/null; then
    docker run --rm \
      -v "${VOLUME_NAME}:/source:ro" \
      -v "${RUN_TEMP_DIR}:/backup" \
      alpine:3.20 tar -czf "/backup/${BACKUP_BASENAME}.tar.gz" -C /source .
  else
    # Host directory fallback
    tar -czf "$RAW_TAR" -C "$VOLUME_NAME" .
  fi

  # Optionally append browser-profile if requested
  if [ "$INCLUDE_BROWSER_PROFILE" = true ]; then
    log_warn "Snapshotting browser-profile volume..."
    if docker volume inspect "vibe_browser_profile" &>/dev/null; then
      docker run --rm \
        -v "vibe_browser_profile:/source:ro" \
        -v "${RUN_TEMP_DIR}:/backup" \
        alpine:3.20 tar -czf "/backup/${BACKUP_BASENAME}_browser_profile.tar.gz" -C /source .
    fi
  fi
else
  log_info "[DRY-RUN] Would create read-only tar snapshot of ${VOLUME_NAME}"
fi

# Encrypt the backup archive
ENCRYPTED_FILE=""
if [ "$CRYPTO_TOOL" = "age" ]; then
  ENCRYPTED_FILE="${OUTPUT_DIR}/${BACKUP_BASENAME}.tar.gz.age"
  log_info "Encrypting backup archive with 'age' -> ${ENCRYPTED_FILE}..."
  if [ "$DRY_RUN" = false ]; then
    if [ -n "${AGE_RECIPIENT:-}" ]; then
      age -r "$AGE_RECIPIENT" -o "$ENCRYPTED_FILE" "$RAW_TAR"
    elif [ -n "${AGE_PASSPHRASE:-}" ]; then
      printf "%s" "$AGE_PASSPHRASE" | age -p -o "$ENCRYPTED_FILE" "$RAW_TAR"
    elif [ -f "${HOME}/.age/key.txt" ]; then
      age -R "${HOME}/.age/key.txt" -o "$ENCRYPTED_FILE" "$RAW_TAR"
    else
      log_warn "No AGE_RECIPIENT or AGE_PASSPHRASE found; age will prompt interactively for passphrase."
      age -p -o "$ENCRYPTED_FILE" "$RAW_TAR"
    fi
    chmod 600 "$ENCRYPTED_FILE"
  else
    log_info "[DRY-RUN] Would encrypt ${RAW_TAR} with age"
  fi
elif [ "$CRYPTO_TOOL" = "gpg" ]; then
  ENCRYPTED_FILE="${OUTPUT_DIR}/${BACKUP_BASENAME}.tar.gz.gpg"
  log_info "Encrypting backup archive with 'gpg' (AES-256) -> ${ENCRYPTED_FILE}..."
  if [ "$DRY_RUN" = false ]; then
    if [ -n "${GPG_PASSPHRASE:-}" ]; then
      gpg --batch --yes --passphrase "$GPG_PASSPHRASE" --symmetric --cipher-algo AES256 -o "$ENCRYPTED_FILE" "$RAW_TAR"
    elif [ -n "${GPG_RECIPIENT:-}" ]; then
      gpg --batch --yes --encrypt --recipient "$GPG_RECIPIENT" -o "$ENCRYPTED_FILE" "$RAW_TAR"
    else
      log_warn "No GPG_PASSPHRASE found; prompting interactively."
      gpg --symmetric --cipher-algo AES256 -o "$ENCRYPTED_FILE" "$RAW_TAR"
    fi
    chmod 600 "$ENCRYPTED_FILE"
  else
    log_info "[DRY-RUN] Would encrypt ${RAW_TAR} with gpg"
  fi
fi

# Off-box replication via rclone (if configured)
if [ -n "$RCLONE_TARGET" ]; then
  log_info "Replicating backup off-box to ${RCLONE_TARGET} using rclone..."
  if command -v rclone &>/dev/null; then
    run_cmd rclone copy "$ENCRYPTED_FILE" "$RCLONE_TARGET"
    log_info "Off-box sync completed successfully."
  else
    log_error "'rclone' command not found. Skipping off-box sync."
  fi
fi

# Retention policy: prune local backups older than RETENTION_DAYS
log_info "Applying local retention policy: purging backups older than ${RETENTION_DAYS} days in ${OUTPUT_DIR}..."
if [ "$DRY_RUN" = false ]; then
  find "$OUTPUT_DIR" -type f -name "vibe_backup_*.tar.gz.*" -mtime +"$RETENTION_DAYS" -exec rm -f {} + || true
else
  log_info "[DRY-RUN] Would delete files matching 'vibe_backup_*.tar.gz.*' older than ${RETENTION_DAYS} days"
fi

echo ""
echo "=========================================================================="
echo "  Backup Completed Successfully!"
echo "=========================================================================="
if [ "$DRY_RUN" = false ]; then
  echo "  Archive:  ${ENCRYPTED_FILE}"
  echo "  Size:     $(du -h "$ENCRYPTED_FILE" | cut -f1)"
fi
echo "  Target:   vibe_data"
echo "  Restore:  See deployment/docs/VPS-SECURITY.md for step-by-step restore steps."
echo "=========================================================================="
