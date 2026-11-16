# Vibe Copilot - Oracle Cloud ARM64 Deployment Guide

This directory contains the production container and provisioning infrastructure for **Vibe (Social Communication Copilot)**, tailored specifically for Oracle Cloud Always Free **Ampere A1 (ARM64 / aarch64)** compute instances.

---

## Architecture Overview

```
                      +-----------------------------+
                      | Private Tailscale Overlay   |
                      |  (tag:vibe-server:443)      |
                      +-----------------------------+
                                     |
                                     | Encrypted WireGuard / TLS
                                     v
[ Oracle Cloud Always Free Ampere A1 (Ubuntu 22.04 LTS ARM64) ]
   +-- Loopback Ingress (127.0.0.1:3001:3001)
   |     +-- Express API & WebSocket Screencast (/ws)
   |     +-- Playwright Native ARM64 Chromium (/usr/bin/chromium)
   |     +-- Persistent Social Sessions (/app/browser-profile, chmod 700)
   |     +-- Anti-Ban Rate Limiter & Message Scheduler
   |
   +-- Internal Network (internal: true, unroutable externally)
   |     +-- Laya Decision Service (Port 8000, System-1 Matrix)
   |
   +-- Hardened Host Environment
         +-- SSH Key-Only / Root Login Disabled
         +-- Fail2ban (24h ban, Tailnet whitelisted)
         +-- Unattended Security Upgrades
         +-- 4GB OOM-Protection Swapfile
         +-- Encrypted Automated Backups (vibe_data volume)
```

---

## Access Architecture & Topologies

Because browser frontends deployed on Cloudflare Pages execute client-side in the user's browser, a backend isolated on a private network cannot be reached unless both sides are networked together. We support two production configurations:

### Topology A: Fully Private Tailnet (Recommended)
- **Zero Public Attack Surface**: No public ports open (ports 22 and 3001 are closed).
- **Access**: Reached only from devices authenticated to your private Tailscale mesh (`https://vibe-copilot.<tailnet>.ts.net`).
- **Frontend**: Served locally (`npm run dev`) or hosted securely behind `tailscale serve`.
- **Backend Binding**: Binds strictly to `127.0.0.1:3001` on the host.

### Topology B: Hybrid Zero Trust with Named Cloudflare Tunnel
- **Access**: Cloudflare Pages connects to a custom domain backed by a **Named Cloudflare Tunnel** (`cloudflared`).
- **Protection**: Enforced with **Cloudflare Access (Zero Trust)** authentication policies (SSO, MFA, Service Tokens).
- **Backend Binding**: Binds strictly to `127.0.0.1:3001`. No inbound firewall ports required.

---

## 1. Quick Start on Oracle Cloud Always Free VM

### Step 1: Create an Ampere A1 Instance
1. Log in to the [Oracle Cloud Console](https://cloud.oracle.com/).
2. Navigate to **Compute** > **Instances** > **Create Instance**.
3. Choose:
   - **Image**: Ubuntu 22.04 LTS (Minimal or Standard)
   - **Shape**: `VM.Standard.A1.Flex` (Ampere ARM processor)
   - **OCPUs**: 1 to 4 OCPUs (Free tier allows up to 4 OCPUs)
   - **Memory**: 6 GB to 24 GB RAM (Free tier allows up to 24 GB)
4. Upload your SSH public key and launch the instance.

> [!IMPORTANT]
> **DO NOT OPEN PORT 3001 IN ORACLE CLOUD SECURITY LISTS!**
> Opening port 3001 to `0.0.0.0/0` exposes your unencrypted REST API and live WebSocket screencast to the public internet. Keep OCI Ingress limited strictly to SSH (port 22) during provisioning, which can later be closed once Tailscale SSH is verified.

---

### Step 2: Run the Automated Hardened Provisioner

SSH into your Oracle instance:
```bash
ssh -i /path/to/private_key ubuntu@<YOUR_ORACLE_PUBLIC_IP>
```

Clone your repository and execute the setup script:
```bash
git clone <YOUR_REPO_URL> vibe
cd vibe
chmod +x deployment/*.sh deployment/tailscale/*.sh

# Run provisioning with automated host hardening
sudo ./deployment/setup-oracle-arm.sh
```

The script will automatically:
- Execute `deployment/harden-vps.sh` (SSH key-only, fail2ban, UFW, kernel sysctl, 4GB swap).
- Install Docker Engine and the Docker Compose plugin for ARM64.
- Generate a cryptographically secure `VIBE_API_KEY` in `.env` with `chmod 600`.
- Launch containers with read-only root filesystems, dropped capabilities, and memory limits.
- Register and start the `vibe-copilot.service` systemd unit for 24/7 background uptime.

---

### Step 3: Connect Private Access Path (Tailscale)

Connect your VPS to your private Tailscale network as the primary, secure ingress path:

```bash
# 1. Preview installation
sudo ./deployment/tailscale/install-host.sh --dry-run

# 2. Provision Tailscale node with tag:vibe-server and HTTPS proxy on port 443
sudo ./deployment/tailscale/install-host.sh

# 3. Apply the ACL policy
# Copy deployment/tailscale/acl-policy.hujson to your Tailscale Admin Console.

# 4. (Optional) Close public SSH (port 22) once Tailscale SSH is verified
sudo ./deployment/tailscale/install-host.sh --close-public-ports
```

---

## 2. Environment Variables Configuration

Copy `backend/.env.example` to `.env` in the repository root (automatically handled by setup script):

```ini
PORT=3001
HOST=0.0.0.0
NODE_ENV=production
LOG_LEVEL=info

# Required Authentication Key (Protected with chmod 600)
VIBE_API_KEY=your-secure-random-key

# Allowed CORS Origins (Frontend URL)
ALLOWED_ORIGINS=http://localhost:5173,https://vibe-copilot.your-tailnet.ts.net

# Timezone Configuration
TZ=Asia/Kolkata

# Laya Decision Service URL (Internal Docker network only)
LAYA_SERVICE_URL=http://vibe-laya:8000
SIMULATE_SEND=false

# Supabase (Optional: Local JSON fallback used if omitted)
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key

# AI Provider Keys
GEMINI_API_KEY=your-gemini-key
GEMINI_MODEL=gemini-1.5-flash
PREFERRED_AI_PROVIDER=gemini

# Anti-Ban Jitter & Quiet Hours
MIN_DELAY_SECONDS=120
MAX_DELAY_SECONDS=420
QUIET_HOURS_START=23:30
QUIET_HOURS_END=08:30
```

---

## 3. Persistent Sessions & Browser Profile Security

The Docker container mounts the `vibe_browser_profile` volume directly to `/app/browser-profile`:
- Active session cookies, tokens, and IndexedDB state for Instagram and WhatsApp persist across container restarts.
- **Security Notice**: This volume contains sensitive live credentials. File permissions are restricted to `chmod 700`, and the volume is **excluded** from automated backups by default.
- See [deployment/docs/VPS-SECURITY.md](file:///c:/Users/Sirisha%20Rajana/Desktop/New%20folder/Test%20Automation/deployment/docs/VPS-SECURITY.md) for full storage protection details.

---

## 4. Encrypted Backups & Disaster Recovery

An automated encrypted backup utility is provided in `deployment/backup.sh`:

```bash
# Execute encrypted backup of vibe_data volume (AES-256 via age or gpg)
sudo ./deployment/backup.sh --output-dir /var/backups/vibe --retention-days 14

# Sync backup off-box to cloud storage via rclone
sudo ./deployment/backup.sh --rclone-target "b2:my-backup-bucket/vibe"
```

To enable automated daily backups at 03:30 UTC:
```bash
sudo cp deployment/systemd/vibe-backup.service /etc/systemd/system/
sudo cp deployment/systemd/vibe-backup.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now vibe-backup.timer
```

---

## 5. Security & Maintenance Commands

```bash
# Check service health and running containers
sudo docker compose --env-file .env -f deployment/docker-compose.yml ps

# View live container logs
sudo docker compose --env-file .env -f deployment/docker-compose.yml logs -f

# Run security audit / re-apply VPS hardening
sudo ./deployment/harden-vps.sh

# Restart background systemd service
sudo systemctl restart vibe-copilot.service

# Emergency Break-Glass:
# If locked out, access Oracle Cloud Console -> Compute -> Instances -> [Instance] -> Console Connection
```
