#!/usr/bin/env bash
# ==============================================================================
# Vibe Copilot - Host-Level Tailscale Installation & Provisioning
# ==============================================================================
# Configures Tailscale as the PRIMARY access path for Vibe Copilot on Oracle ARM64.
#
# Features:
#   - Installs official Tailscale package repository & daemon (idempotent)
#   - Registers node with Tailscale SSH and tag:vibe-server
#   - Disables MagicDNS on the node (--accept-dns=false) to keep VPS DNS stable
#   - Configures `tailscale serve` to terminate TLS on port 443 and proxy to 127.0.0.1:3001
#   - Secures UFW firewall: allows in on tailscale0 interface
#   - Provides safe guidance and break-glass procedures for disabling public SSH/3001
#
# Usage:
#   ./install-host.sh [OPTIONS]
#
# Options:
#   -n, --dry-run             Preview operations without making any changes
#   -k, --auth-key <KEY>      Tailscale reusable/ephemeral auth key (or use TS_AUTHKEY env)
#   -p, --backend-port <PORT> Local backend port to proxy (default: 3001)
#   --close-public-ports      Disable public UFW rules for port 22 and 3001 immediately
#   -h, --help                Show this help message
# ==============================================================================

set -euo pipefail

DRY_RUN=false
AUTH_KEY="${TS_AUTHKEY:-}"
BACKEND_PORT="3001"
CLOSE_PUBLIC_PORTS=false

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
Usage: ./install-host.sh [OPTIONS]

Install and configure host-level Tailscale for Vibe Copilot.

Options:
  -n, --dry-run             Simulate steps without applying any changes
  -k, --auth-key <KEY>      Tailscale auth key (pre-auth key with tag:vibe-server)
  -p, --backend-port <PORT> Port of local backend service (default: 3001)
  --close-public-ports      Remove public UFW rules for port 22 and 3001
  -h, --help                Show this help message
EOF
}

# Parse command line flags
while [[ $# -gt 0 ]]; do
  case "$1" in
    -n|--dry-run)
      DRY_RUN=true
      shift
      ;;
    -k|--auth-key)
      AUTH_KEY="$2"
      shift 2
      ;;
    -p|--backend-port)
      BACKEND_PORT="$2"
      shift 2
      ;;
    --close-public-ports)
      CLOSE_PUBLIC_PORTS=true
      shift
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

if [ "$EUID" -ne 0 ] && [ "$DRY_RUN" = false ]; then
  log_error "This script must be run as root or with sudo."
  exit 1
fi

log_info "=== Starting Tailscale Provisioning for Vibe Copilot ==="
if [ "$DRY_RUN" = true ]; then
  log_warn "DRY-RUN mode enabled. No commands will be executed."
fi

# 1. Install Tailscale if not present
if ! command -v tailscale &>/dev/null; then
  log_info "[1/5] Installing Tailscale from official package repository..."
  run_cmd mkdir -p --mode=0755 /usr/share/keyrings
  if [ "$DRY_RUN" = false ]; then
    curl -fsSL https://pkgs.tailscale.com/stable/ubuntu/jammy.noarmor.gpg | tee /usr/share/keyrings/tailscale-archive-keyring.gpg >/dev/null
    curl -fsSL https://pkgs.tailscale.com/stable/ubuntu/jammy.tailscale-repo.list | tee /etc/apt/sources.list.d/tailscale.list >/dev/null
    apt-get update -qq
    apt-get install -y tailscale
  else
    printf "\033[1;34m[DRY-RUN]\033[0m Fetch Tailscale GPG key and install apt package\n"
  fi
else
  log_info "[1/5] Tailscale is already installed ($(tailscale version | head -n1))."
fi

# 2. Enable and start tailscaled daemon
log_info "[2/5] Ensuring tailscaled service is enabled and running..."
run_cmd systemctl enable --now tailscaled

# 3. Authenticate and bring up Tailscale interface
log_info "[3/5] Bringing up Tailscale node with tag:vibe-server..."
UP_ARGS=(
  --ssh
  --advertise-tags=tag:vibe-server
  --accept-dns=false
  --hostname=vibe-copilot
)

if [ -n "$AUTH_KEY" ]; then
  UP_ARGS+=(--authkey="$AUTH_KEY")
fi

# Check current Tailscale backend status
TS_BACKEND_STATE="NeedsLogin"
if command -v tailscale &>/dev/null && [ "$DRY_RUN" = false ]; then
  TS_BACKEND_STATE="$(tailscale status --json 2>/dev/null | grep -o '"BackendState": *"[^"]*"' | cut -d'"' -f4 || echo "NeedsLogin")"
fi

if [ "$TS_BACKEND_STATE" = "Running" ]; then
  log_info "Tailscale is already authenticated and running. Updating configuration flags..."
  run_cmd tailscale set "${UP_ARGS[@]}"
else
  log_info "Running 'tailscale up'..."
  if [ -z "$AUTH_KEY" ] && [ "$DRY_RUN" = false ]; then
    log_warn "No auth key provided. Tailscale will print an interactive login URL."
  fi
  run_cmd tailscale up "${UP_ARGS[@]}"
fi

# 4. Configure `tailscale serve` for HTTPS terminating proxy on port 443
log_info "[4/5] Configuring 'tailscale serve' for HTTPS termination on port 443 -> 127.0.0.1:${BACKEND_PORT}..."
# tailscale serve will automatically generate a Let's Encrypt TLS cert for the node's MagicDNS domain
run_cmd tailscale serve --bg --https=443 "http://127.0.0.1:${BACKEND_PORT}"

# 5. UFW Firewall Adjustment
log_info "[5/5] Configuring UFW rules for Tailscale interface..."
if command -v ufw &>/dev/null; then
  # Allow all incoming connections on the secure WireGuard tailscale0 interface
  run_cmd ufw allow in on tailscale0 comment 'Allow inbound on Tailscale mesh interface'
  
  if [ "$CLOSE_PUBLIC_PORTS" = true ]; then
    log_warn "Closing public ports 22 and ${BACKEND_PORT} in UFW..."
    run_cmd ufw delete allow "${BACKEND_PORT}/tcp" || true
    run_cmd ufw delete allow 22/tcp || true
    run_cmd ufw reload || true
    log_info "Public ports closed. Access now restricted to Tailscale mesh!"
  else
    log_info "Public ports remain open. To close public port 22 and ${BACKEND_PORT} after verifying Tailscale access:"
    echo "    sudo ufw delete allow ${BACKEND_PORT}/tcp"
    echo "    sudo ufw delete allow 22/tcp"
    echo "    sudo ufw reload"
  fi
fi

# Summary & Output
echo ""
echo "=========================================================================="
echo "  Tailscale Host Provisioning Complete!"
echo "=========================================================================="
if [ "$DRY_RUN" = false ]; then
  TAILSCALE_IP="$(tailscale ip -4 2>/dev/null || echo "100.x.y.z")"
  NODE_FQDN="$(tailscale status --json 2>/dev/null | grep -o '"CertDomains": *\[[^]]*\]' | grep -o '"[^"]*"' | tr -d '"' | head -n1 || echo "")"
  if [ -n "$NODE_FQDN" ]; then
    echo "  - Private HTTPS Endpoint: https://${NODE_FQDN}"
  fi
  echo "  - Tailnet IPv4 Address:  ${TAILSCALE_IP}"
  echo "  - Tailscale SSH:         ssh ubuntu@vibe-copilot (via tailscale ssh)"
fi
echo ""
echo "  [BREAK-GLASS RESCUE PROCEDURE]:"
echo "  If Tailscale connectivity is lost after closing public port 22:"
echo "    1. Open Oracle Cloud Console -> Compute -> Instances -> [vibe-instance]."
echo "    2. Under 'Resources' on the left menu, click 'Console connection'."
echo "    3. Click 'Launch Cloud Shell connection' or 'Create local connection'."
echo "    4. Log in directly via serial console to diagnose network or restart tailscaled:"
echo "       sudo ufw allow 22/tcp && sudo systemctl restart tailscaled"
echo "=========================================================================="
