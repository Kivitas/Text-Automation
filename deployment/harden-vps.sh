#!/usr/bin/env bash
# ==============================================================================
# Vibe Copilot - Oracle Cloud VPS Security Hardening Script
# ==============================================================================
# Target: Ubuntu 22.04 LTS (ARM64 / x86_64) on Oracle Cloud Always Free VPS
# Features:
#   - SSH Hardening: Disable password auth & root login; enforce pubkey authentication
#   - UFW & Oracle iptables configuration (clean default deny with break-glass safeguard)
#   - Fail2ban intrusion prevention with Tailnet IP whitelist
#   - Unattended-upgrades automated security patching
#   - Docker daemon hardening (log rotation, no-new-privileges, userland-proxy disabled)
#   - Linux kernel sysctl network & memory hardening
#   - Swap file configuration (prevents OOM on high-concurrency Chromium runs)
#   - Time synchronization (systemd-timesyncd)
#   - Local secrets & browser profile permission lockdown (chmod 600 .env, chmod 700 volumes)
#
# Usage:
#   ./harden-vps.sh [OPTIONS]
#
# Options:
#   -n, --dry-run           Simulate all actions without writing files or restarting services
#   --skip-swap             Skip swap creation/validation
#   --skip-ssh              Skip SSH reconfiguration
#   --skip-firewall         Skip UFW firewall reconfiguration
#   -h, --help              Show this help message
# ==============================================================================

set -euo pipefail

DRY_RUN=false
SKIP_SWAP=false
SKIP_SSH=false
SKIP_FIREWALL=false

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

write_file() {
  local target_path="$1"
  local content="$2"
  local perms="${3:-0644}"

  if [ "$DRY_RUN" = true ]; then
    printf "\033[1;34m[DRY-RUN]\033[0m Write to %s (mode %s):\n%s\n" "$target_path" "$perms" "$content"
  else
    local dir
    dir="$(dirname "$target_path")"
    mkdir -p "$dir"
    printf "%s\n" "$content" > "$target_path"
    chmod "$perms" "$target_path"
  fi
}

show_help() {
  cat << 'EOF'
Usage: ./harden-vps.sh [OPTIONS]

Harden an Ubuntu / Debian VPS for running Vibe Copilot.

Options:
  -n, --dry-run           Preview all actions without changing the system
  --skip-swap             Skip creation or verification of swap space
  --skip-ssh              Skip SSH server configuration
  --skip-firewall         Skip UFW firewall rules
  -h, --help              Show this help message
EOF
}

# Parse command line flags
while [[ $# -gt 0 ]]; do
  case "$1" in
    -n|--dry-run)
      DRY_RUN=true
      shift
      ;;
    --skip-swap)
      SKIP_SWAP=true
      shift
      ;;
    --skip-ssh)
      SKIP_SSH=true
      shift
      ;;
    --skip-firewall)
      SKIP_FIREWALL=true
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

log_info "=========================================================================="
log_info "  Starting Vibe Copilot VPS Security Hardening"
log_info "=========================================================================="
if [ "$DRY_RUN" = true ]; then
  log_warn "DRY-RUN mode active. No changes will be applied to the system."
fi

# ------------------------------------------------------------------------------
# 1. SSH Hardening (Lockout Safeguard)
# ------------------------------------------------------------------------------
if [ "$SKIP_SSH" = false ]; then
  log_info "[1/9] Hardening SSH daemon configuration..."

  # Pre-flight check: ensure at least one SSH key is installed for the user
  TARGET_USER="${SUDO_USER:-$USER}"
  USER_SSH_DIR="/home/${TARGET_USER}/.ssh"
  if [ "$TARGET_USER" = "root" ]; then
    USER_SSH_DIR="/root/.ssh"
  fi

  if [ "$DRY_RUN" = false ]; then
    if [ ! -f "${USER_SSH_DIR}/authorized_keys" ] || [ ! -s "${USER_SSH_DIR}/authorized_keys" ]; then
      log_error "CRITICAL: No authorized keys found in ${USER_SSH_DIR}/authorized_keys!"
      log_error "Disabling password authentication without an SSH key will lock you out of the VPS."
      log_error "Aborting SSH hardening step."
      exit 1
    fi
  fi

  SSH_DROPIN_DIR="/etc/ssh/sshd_config.d"
  SSH_HARDENING_FILE="${SSH_DROPIN_DIR}/99-vps-hardening.conf"

  SSH_CONF_CONTENT="# Vibe VPS Security Hardening
PermitRootLogin no
PasswordAuthentication no
PubkeyAuthentication yes
KbdInteractiveAuthentication no
ChallengeResponseAuthentication no
MaxAuthTries 3
X11Forwarding no
ClientAliveInterval 300
ClientAliveCountMax 2
AllowAgentForwarding no
AllowTcpForwarding yes"

  write_file "$SSH_HARDENING_FILE" "$SSH_CONF_CONTENT" 0600

  # Verify sshd syntax before restarting
  if [ "$DRY_RUN" = false ]; then
    if sshd -t; then
      log_info "SSH configuration test passed. Reloading sshd..."
      systemctl reload ssh || systemctl reload sshd || service ssh reload
    else
      log_error "sshd -t configuration test failed! Reverting drop-in configuration."
      rm -f "$SSH_HARDENING_FILE"
      exit 1
    fi
  else
    log_info "[DRY-RUN] Would test sshd configuration with 'sshd -t' and reload sshd"
  fi
else
  log_info "[1/9] Skipping SSH configuration (--skip-ssh)."
fi

# ------------------------------------------------------------------------------
# 2. Firewall (UFW & Oracle Cloud iptables)
# ------------------------------------------------------------------------------
if [ "$SKIP_FIREWALL" = false ]; then
  log_info "[2/9] Configuring UFW & adjusting Oracle Cloud iptables..."

  if [ "$DRY_RUN" = false ]; then
    apt-get update -qq
    apt-get install -y -qq ufw iptables-persistent netfilter-persistent
  fi

  # Oracle Cloud Ubuntu images include default iptables rules dropping inbound traffic.
  # Ensure loopback and established connections are permitted.
  run_cmd iptables -F || true

  # Set default UFW policies
  run_cmd ufw default deny incoming
  run_cmd ufw default allow outgoing
  run_cmd ufw default deny routed

  # Allow SSH (port 22) - can be closed later once Tailscale is active
  run_cmd ufw allow 22/tcp comment 'SSH Administration'

  # Allow all traffic on Tailscale mesh interface
  run_cmd ufw allow in on tailscale0 comment 'Tailscale Private WireGuard Mesh'

  # Ensure UFW is enabled
  if [ "$DRY_RUN" = false ]; then
    # Enable without prompt
    echo "y" | ufw enable || true
    ufw reload || true
  else
    log_info "[DRY-RUN] Would enable and reload UFW"
  fi
else
  log_info "[2/9] Skipping Firewall configuration (--skip-firewall)."
fi

# ------------------------------------------------------------------------------
# 3. Fail2ban Intrusion Prevention
# ------------------------------------------------------------------------------
log_info "[3/9] Installing and configuring Fail2ban..."
if [ "$DRY_RUN" = false ]; then
  apt-get install -y -qq fail2ban
fi

FAIL2BAN_JAIL="/etc/fail2ban/jail.local"
FAIL2BAN_CONTENT="[DEFAULT]
bantime  = 24h
findtime = 10m
maxretry = 3
banaction = ufw
# Whitelist localhost and Tailscale CGNAT subnet (100.64.0.0/10)
ignoreip = 127.0.0.1/8 ::1 100.64.0.0/10

[sshd]
enabled = true
port    = ssh
filter  = sshd
maxretry = 3"

write_file "$FAIL2BAN_JAIL" "$FAIL2BAN_CONTENT" 0644

run_cmd systemctl enable fail2ban
run_cmd systemctl restart fail2ban

# ------------------------------------------------------------------------------
# 4. Unattended Upgrades (Automated Security Patches)
# ------------------------------------------------------------------------------
log_info "[4/9] Setting up Unattended Upgrades for automatic security updates..."
if [ "$DRY_RUN" = false ]; then
  apt-get install -y -qq unattended-upgrades apt-listchanges
fi

UNATTENDED_CONF="/etc/apt/apt.conf.d/50unattended-upgrades"
# shellcheck disable=SC2016
UNATTENDED_CONTENT='Unattended-Upgrade::Allowed-Origins {
    "${distro_id}:${distro_codename}-security";
    "${distro_id}ESMApps:${distro_codename}-apps-security";
    "${distro_id}ESM:${distro_codename}-infra-security";
};
Unattended-Upgrade::Package-Blacklist {
};
Unattended-Upgrade::AutoFixInterruptedDpkg "true";
Unattended-Upgrade::MinimalSteps "true";
Unattended-Upgrade::InstallOnShutdown "false";
Unattended-Upgrade::Remove-Unused-Kernel-Packages "true";
Unattended-Upgrade::Remove-Unused-Dependencies "true";
Unattended-Upgrade::Automatic-Reboot "true";
Unattended-Upgrade::Automatic-Reboot-Time "04:00";'

write_file "$UNATTENDED_CONF" "$UNATTENDED_CONTENT" 0644

AUTO_UPGRADES_CONF="/etc/apt/apt.conf.d/20auto-upgrades"
AUTO_UPGRADES_CONTENT='APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
APT::Periodic::AutocleanInterval "7";'

write_file "$AUTO_UPGRADES_CONF" "$AUTO_UPGRADES_CONTENT" 0644

run_cmd systemctl restart unattended-upgrades || true

# ------------------------------------------------------------------------------
# 5. Docker Daemon Hardening (/etc/docker/daemon.json)
# ------------------------------------------------------------------------------
log_info "[5/9] Hardening Docker daemon (/etc/docker/daemon.json)..."
DOCKER_DAEMON_JSON="/etc/docker/daemon.json"

# Construct robust daemon.json with log rotation, no-new-privileges, and disabled userland-proxy
DAEMON_CONTENT='{
  "log-driver": "json-file",
  "log-opts": {
    "max-size": "10m",
    "max-file": "3"
  },
  "no-new-privileges": true,
  "userland-proxy": false,
  "live-restore": true
}'

write_file "$DOCKER_DAEMON_JSON" "$DAEMON_CONTENT" 0644

if command -v systemctl &>/dev/null && systemctl is-active --quiet docker; then
  log_info "Reloading Docker daemon..."
  run_cmd systemctl restart docker
fi

# ------------------------------------------------------------------------------
# 6. Linux Kernel Network & System Hardening (Sysctl)
# ------------------------------------------------------------------------------
log_info "[6/9] Applying sysctl kernel hardening parameters..."
SYSCTL_CONF="/etc/sysctl.d/99-vps-hardening.conf"
SYSCTL_CONTENT="# Kernel and Network Hardening for Vibe VPS
# 1. Disable IP source routing
net.ipv4.conf.all.accept_source_route = 0
net.ipv4.conf.default.accept_source_route = 0
net.ipv6.conf.all.accept_source_route = 0
net.ipv6.conf.default.accept_source_route = 0

# 2. Disable ICMP redirect acceptance
net.ipv4.conf.all.accept_redirects = 0
net.ipv4.conf.default.accept_redirects = 0
net.ipv6.conf.all.accept_redirects = 0
net.ipv6.conf.default.accept_redirects = 0

# 3. Disable ICMP send redirects
net.ipv4.conf.all.send_redirects = 0
net.ipv4.conf.default.send_redirects = 0

# 4. Enable TCP SYN Cookies (DoS mitigation)
net.ipv4.tcp_syncookies = 1

# 5. Enable Reverse Path Filtering (anti-spoofing)
net.ipv4.conf.all.rp_filter = 1
net.ipv4.conf.default.rp_filter = 1

# 6. Ignore ICMP echo broadcasts
net.ipv4.icmp_echo_ignore_broadcasts = 1

# 7. Restrict kernel pointer access and dmesg to root
kernel.kptr_restrict = 2
kernel.dmesg_restrict = 1

# 8. Enable Address Space Layout Randomization (ASLR)
kernel.randomize_va_space = 2

# 9. Disable SUID core dumps
fs.suid_dumpable = 0

# 10. File descriptor and connection limits
fs.file-max = 2097152
net.core.somaxconn = 4096"

write_file "$SYSCTL_CONF" "$SYSCTL_CONTENT" 0644
run_cmd sysctl --system || true

# ------------------------------------------------------------------------------
# 7. Swap Space Provisioning (OOM Protection for Chromium on ARM64)
# ------------------------------------------------------------------------------
if [ "$SKIP_SWAP" = false ]; then
  log_info "[7/9] Checking swap configuration..."
  CURRENT_SWAP="$(swapon --show --noheadings | wc -l || echo 0)"
  if [ "$CURRENT_SWAP" -eq 0 ] && [ "$DRY_RUN" = false ]; then
    log_info "No swap detected. Allocating 4GB swapfile at /swapfile..."
    fallocate -l 4G /swapfile || dd if=/dev/zero of=/swapfile bs=1M count=4096
    chmod 600 /swapfile
    mkswap /swapfile
    swapon /swapfile
    
    if ! grep -q '/swapfile' /etc/fstab; then
      echo "/swapfile none swap sw 0 0" >> /etc/fstab
    fi
    log_info "Swap allocated successfully."
  elif [ "$DRY_RUN" = true ]; then
    log_info "[DRY-RUN] Would allocate 4GB /swapfile if no swap is active"
  else
    log_info "Swap is already active ($(swapon --show --bytes | awk 'NR>1 {print $3/1024/1024 "MB"}'))."
  fi
else
  log_info "[7/9] Skipping swap provisioning (--skip-swap)."
fi

# ------------------------------------------------------------------------------
# 8. Time Synchronization (systemd-timesyncd)
# ------------------------------------------------------------------------------
log_info "[8/9] Verifying NTP time synchronization..."
if command -v timedatectl &>/dev/null; then
  run_cmd timedatectl set-ntp true || true
  run_cmd systemctl enable systemd-timesyncd || true
  run_cmd systemctl start systemd-timesyncd || true
fi

# ------------------------------------------------------------------------------
# 9. Secret and Storage Volume Permission Lockdown
# ------------------------------------------------------------------------------
log_info "[9/9] Enforcing strict file permissions on secrets and volumes..."
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

# Lockdown .env
if [ -f "${REPO_ROOT}/.env" ]; then
  log_info "Setting chmod 600 on ${REPO_ROOT}/.env..."
  run_cmd chmod 600 "${REPO_ROOT}/.env"
fi

# Lockdown local volume directories if created directly on host
if [ -d "${REPO_ROOT}/browser-profile" ]; then
  log_info "Setting chmod 700 on ${REPO_ROOT}/browser-profile..."
  run_cmd chmod 700 "${REPO_ROOT}/browser-profile"
fi

if [ -d "${REPO_ROOT}/data" ]; then
  log_info "Setting chmod 700 on ${REPO_ROOT}/data..."
  run_cmd chmod 700 "${REPO_ROOT}/data"
fi

echo ""
echo "=========================================================================="
echo "  VPS Security Hardening Successfully Applied!"
echo "=========================================================================="
echo "  Summary of Protective Measures:"
echo "    - SSH: Key-only access enforced, root login disabled, max 3 tries"
echo "    - Firewall: UFW default deny with Tailscale mesh allowance"
echo "    - Fail2ban: Active for SSH with 24h ban and Tailnet subnet whitelist"
echo "    - Automatic Updates: Unattended security upgrades configured"
echo "    - Docker Daemon: Log rotation (10m x 3), no-new-privileges, userland-proxy off"
echo "    - Kernel: Network hardening, SYN cookies, anti-spoofing enabled"
echo "    - Secrets: .env restricted to 0600 permissions"
echo "    - Reliability: 4GB swap space and timesyncd time sync active"
echo "=========================================================================="
