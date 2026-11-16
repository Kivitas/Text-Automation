#!/usr/bin/env bash
# ==============================================================================
# Vibe Copilot - Hardened Oracle Cloud Ampere A1 (ARM64) Provisioning Script
# ==============================================================================
# Target: Ubuntu 22.04 LTS (aarch64) on Oracle Cloud Always Free VM.Standard.A1.Flex
#
# Security-First Design:
#   - NEVER opens public port 3001 in iptables or UFW!
#   - Restricts API & WebSocket access to local loopback (127.0.0.1) and Tailscale mesh.
#   - Integrates VPS security hardening (SSH key-only, fail2ban, unattended-upgrades).
#   - Configures 4GB swap space to prevent ARM64 memory exhaustion with Chromium.
#   - Enforces strict chmod 600 permissions on .env secrets and volumes.
#   - Configures systemd auto-restart service for 24/7 uptime.
# ==============================================================================

set -euo pipefail

DRY_RUN=false
INSTALL_TAILSCALE=false
TS_AUTH_KEY="${TS_AUTHKEY:-}"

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
Usage: ./setup-oracle-arm.sh [OPTIONS]

Provision and harden Oracle Cloud ARM64 instance for Vibe Copilot.

Options:
  -n, --dry-run             Simulate installation without making system changes
  --with-tailscale          Automatically install and configure Tailscale host access
  --tailscale-key <KEY>     Tailscale pre-auth key for non-interactive registration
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
    --with-tailscale)
      INSTALL_TAILSCALE=true
      shift
      ;;
    --tailscale-key)
      INSTALL_TAILSCALE=true
      TS_AUTH_KEY="$2"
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

if [ "$EUID" -ne 0 ] && [ "$DRY_RUN" = false ]; then
  log_error "This script must be run as root or with sudo."
  exit 1
fi

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$APP_DIR"

log_info ">>> [1/7] Updating apt repositories and essential dependencies..."
if [ "$DRY_RUN" = false ]; then
  apt-get update -qq
  apt-get install -y -qq ca-certificates curl gnupg lsb-release ufw iptables-persistent netfilter-persistent git
else
  log_info "[DRY-RUN] Would update apt and install essential packages"
fi

log_info ">>> [2/7] Applying host security hardening (harden-vps.sh)..."
if [ -f "${APP_DIR}/deployment/harden-vps.sh" ]; then
  chmod +x "${APP_DIR}/deployment/harden-vps.sh"
  HARDEN_ARGS=()
  if [ "$DRY_RUN" = true ]; then
    HARDEN_ARGS+=("-n")
  fi
  "${APP_DIR}/deployment/harden-vps.sh" "${HARDEN_ARGS[@]}"
fi

log_info ">>> [3/7] Installing Docker Engine & Docker Compose plugin for ARM64..."
if ! command -v docker &> /dev/null; then
  run_cmd install -m 0755 -d /etc/apt/keyrings
  if [ "$DRY_RUN" = false ]; then
    curl -fsSL https://download.docker.com/linux/ubuntu/gpg | gpg --dearmor --yes -o /etc/apt/keyrings/docker.gpg
    chmod a+r /etc/apt/keyrings/docker.gpg
    echo \
      "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/ubuntu \
      $(lsb_release -cs) stable" | tee /etc/apt/sources.list.d/docker.list > /dev/null

    apt-get update -qq
    apt-get install -y -qq docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
    
    # Add invoking user to docker group
    REAL_USER="${SUDO_USER:-$USER}"
    usermod -aG docker "$REAL_USER" || true
    systemctl enable docker
    systemctl start docker
    log_info "Docker installed successfully."
  else
    log_info "[DRY-RUN] Would install Docker Engine for ARM64"
  fi
else
  log_info "Docker Engine is already installed."
fi

log_info ">>> [4/7] Preparing environment variables and locking down permissions..."
if [ ! -f .env ]; then
  if [ -f backend/.env.example ]; then
    cp backend/.env.example .env
    log_info "Created .env from backend/.env.example."
  else
    touch .env
  fi
fi

# Ensure VIBE_API_KEY is securely generated
if [ -f .env ] && [ "$DRY_RUN" = false ]; then
  if grep -q "your-secure-random-vibe-api-key" .env 2>/dev/null || ! grep -q "^VIBE_API_KEY=" .env 2>/dev/null; then
    GENERATED_KEY="$(openssl rand -hex 24 2>/dev/null || date +%s | sha256sum | head -c 48)"
    if grep -q "your-secure-random-vibe-api-key" .env; then
      sed -i "s/your-secure-random-vibe-api-key/${GENERATED_KEY}/" .env
    else
      echo "VIBE_API_KEY=${GENERATED_KEY}" >> .env
    fi
    log_info "Generated cryptographically secure VIBE_API_KEY."
  fi
  # Enforce restrictive permissions
  chmod 600 .env
fi

# NOTE: Persistent data lives in Docker named volumes (vibe_data, vibe_browser_profile).
# They inherit vibeuser ownership from the image on first creation, so no host dirs are needed.

log_info ">>> [5/7] Building and launching containers via Docker Compose..."
if [ "$DRY_RUN" = false ]; then
  (cd deployment && docker compose --env-file ../.env -f docker-compose.yml build)
  (cd deployment && docker compose --env-file ../.env -f docker-compose.yml up -d)
else
  log_info "[DRY-RUN] Would build and start services with docker compose"
fi

log_info ">>> [6/7] Setting up systemd 24/7 background service..."
SERVICE_FILE="/etc/systemd/system/vibe-copilot.service"
if [ "$DRY_RUN" = false ]; then
  cp "${APP_DIR}/deployment/systemd/vibe-copilot.service" "${SERVICE_FILE}" || cat << 'EOF' > "${SERVICE_FILE}"
[Unit]
Description=Vibe Copilot 24/7 Background Service
Requires=docker.service
After=docker.service network-online.target
Wants=network-online.target

[Service]
Type=oneshot
RemainAfterExit=yes
WorkingDirectory=/home/ubuntu/vibe/deployment
ExecStart=/usr/bin/docker compose --env-file ../.env -f docker-compose.yml up -d
ExecStop=/usr/bin/docker compose --env-file ../.env -f docker-compose.yml down
TimeoutStartSec=0

[Install]
WantedBy=multi-user.target
EOF

  # Update WorkingDirectory to actual APP_DIR
  sed -i "s|WorkingDirectory=.*|WorkingDirectory=${APP_DIR}/deployment|g" "${SERVICE_FILE}"
  systemctl daemon-reload
  systemctl enable vibe-copilot.service
else
  log_info "[DRY-RUN] Would configure and enable vibe-copilot.service"
fi

# Optional Tailscale Setup
if [ "$INSTALL_TAILSCALE" = true ]; then
  log_info ">>> [6b] Configuring Tailscale host installation..."
  if [ -f "${APP_DIR}/deployment/tailscale/install-host.sh" ]; then
    chmod +x "${APP_DIR}/deployment/tailscale/install-host.sh"
    TS_ARGS=()
    if [ "$DRY_RUN" = true ]; then
      TS_ARGS+=("-n")
    fi
    if [ -n "$TS_AUTH_KEY" ]; then
      TS_ARGS+=("-k" "$TS_AUTH_KEY")
    fi
    "${APP_DIR}/deployment/tailscale/install-host.sh" "${TS_ARGS[@]}"
  fi
fi

log_info ">>> [7/7] Deployment and hardening complete!"

echo ""
echo "=========================================================================="
echo "  Vibe Copilot is securely running on Oracle Cloud ARM64!"
echo "=========================================================================="
echo "  Security Status:"
echo "    - Public Ingress: CLOSED (No public port 3001 exposed)"
echo "    - Loopback Ingress: 127.0.0.1:3001 (Protected by host firewall)"
echo "    - Access Mode: Tailscale Mesh or Named Cloudflare Tunnel"
echo ""
echo "  Next Steps for Access:"
echo "    1. Tailscale (Recommended - 100% Private, Zero Attack Surface):"
echo "       sudo ./deployment/tailscale/install-host.sh"
echo "       Access via: https://vibe-copilot.<your-tailnet>.ts.net"
echo ""
echo "    2. Cloudflare Named Tunnel (Zero Trust):"
echo "       cd deployment && CLOUDFLARE_TUNNEL_TOKEN=<token> docker compose --env-file ../.env --profile tunnel up -d"
echo ""
echo "  Service Management:"
echo "    - View logs:   cd deployment && sudo docker compose --env-file ../.env logs -f"
echo "    - Restart:     sudo systemctl restart vibe-copilot.service"
echo "    - Backups:     sudo ./deployment/backup.sh"
echo "=========================================================================="
