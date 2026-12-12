# Vibe Copilot - Production VPS Security & Hardening Guide

This document defines the security architecture, threat model, access topologies, hardening checklist, backup/restore procedures, and incident response runbook for running **Vibe Copilot** on an Oracle Cloud Infrastructure (OCI) Ampere A1 (ARM64) or standard Linux VPS.

---

## Table of Contents

1. [Threat Model & Asset Catalog](#1-threat-model--asset-catalog)
2. [Access Architecture & Topologies](#2-access-architecture--topologies)
   - [Topology A: Fully Private Tailnet (Recommended)](#topology-a-fully-private-tailnet-recommended)
   - [Topology B: Hybrid Zero Trust with Named Cloudflare Tunnel](#topology-b-hybrid-zero-trust-with-named-cloudflare-tunnel)
   - [Break-Glass Emergency Rescue](#break-glass-emergency-rescue)
3. [Tailscale Private Overlay Implementation](#3-tailscale-private-overlay-implementation)
   - [Host Installation vs Docker Profile](#host-installation-vs-docker-profile)
   - [Tailscale ACL Policy (HuJSON)](#tailscale-acl-policy-hujson)
   - [Tailscale Serve HTTPS Termination & WebSockets](#tailscale-serve-https-termination--websockets)
4. [VPS & Container Hardening](#4-vps--container-hardening)
   - [Automated Hardening Script (`harden-vps.sh`)](#automated-hardening-script-harden-vpssh)
   - [SSH & Firewall Hardening](#ssh--firewall-hardening)
   - [Docker Daemon Hardening](#docker-daemon-hardening)
   - [Compose Container Isolation & Seccomp](#compose-container-isolation--seccomp)
5. [Browser Profile Security & Data Protection](#5-browser-profile-security--data-protection)
6. [Encrypted Backups & Disaster Recovery](#6-encrypted-backups--disaster-recovery)
   - [Backup Execution & Defaults](#backup-execution--defaults)
   - [Systemd Timer Automation](#systemd-timer-automation)
   - [Step-by-Step Restoration Verification](#step-by-step-restoration-verification)
7. [Incident Response Runbook](#7-incident-response-runbook)
   - [Immediate Containment](#immediate-containment)
   - [Session Revocation (Instagram & WhatsApp)](#session-revocation-instagram--whatsapp)
   - [Credential Rotation](#credential-rotation)
   - [Forensic Sanitization & Re-provisioning](#forensic-sanitization--re-provisioning)
8. [Monitoring & Healthchecks](#8-monitoring--healthchecks)

---

## 1. Threat Model & Asset Catalog

### High-Value Assets

| Asset | Location | Impact of Compromise |
| :--- | :--- | :--- |
| **Active Social Sessions** | `vibe_browser_profile` volume (`/app/browser-profile`) | **CRITICAL**: Attacker gains full read/write access to Instagram DMs, WhatsApp messages, and can impersonate the user. |
| **API Secret Key** | `VIBE_API_KEY` in `.env` | **CRITICAL**: Allows unauthenticated callers to execute automation tasks, dump message logs, and trigger browser navigations. |
| **Cloud Database Access** | `SUPABASE_SERVICE_ROLE_KEY` in `.env` | **CRITICAL**: Bypasses Row Level Security (RLS) on PostgreSQL, allowing exfiltration or tampering of entire conversation histories. |
| **AI Provider Keys** | Gemini, Anthropic, OpenRouter API keys in `.env` | **HIGH**: Financial loss through quota exhaustion or account takeover. |
| **Live Browser Screencast** | WebSocket (`ws://<host>:3001/ws`) | **HIGH**: Passive surveillance of screen captures, two-factor SMS codes, and personal contacts. |

### Threat Vectors & Mitigations

```
                [ Untrusted Internet ]
                          |
      X (Blocked)         |         X (Blocked)
   [ Public Port 22 ]     |      [ Public Port 3001 ]
      SSH Brute Force     |       API & WebSocket Sniffing
                          v
        +-----------------------------------+
        |       WireGuard Mesh Layer        |
        |  Tailscale (tag:vibe-server:443)   |
        +-----------------------------------+
                          |
                (Encrypted Tunnel)
                          v
        +-----------------------------------+
        |  VPS Host (127.0.0.1 Loopback)    |
        |  +-- Docker: read_only, cap_drop  |
        |  +-- Memory & CPU Limits          |
        |  +-- Isolated internal network     |
        +-----------------------------------+
```

1. **Public Port Exposure (Port 3001)**:
   - *Risk*: Plaintext HTTP/WebSocket stream intercepted across public transit; denial-of-service against Node.js runtime.
   - *Mitigation*: Never bind port 3001 to `0.0.0.0`. Backend binds strictly to `127.0.0.1:3001:3001` or container network. Ingress is permitted ONLY through Tailscale or Named Cloudflare Tunnel with Zero Trust authentication.
2. **Instagram & WhatsApp Session Theft**:
   - *Risk*: Compromised backups, volume leaks, or unprivileged container escape.
   - *Mitigation*: Exclude `browser-profile` volume from automated backups by default; mount volumes with `chmod 700`; apply `no-new-privileges` and non-root user execution (`vibeuser`).
3. **SSH Brute-Force & Credential Stuffing**:
   - *Risk*: Botnet brute-forcing standard SSH port 22 on public cloud IPs.
   - *Mitigation*: Disable password authentication entirely; disable root login; enforce Tailscale SSH with periodic check-mode re-authentication; protect port 22 with fail2ban during migration.
4. **Cloudflare Quick Tunnel Discovery**:
   - *Risk*: `trycloudflare.com` random domains are published to public Certificate Transparency logs and easily scraped by adversaries.
   - *Mitigation*: Strictly avoid quick tunnels in production. Use **Named Cloudflare Tunnels** protected by Cloudflare Access policies, or use **Tailscale Serve**.

---

## 2. Access Architecture & Topologies

### Understanding the Frontend / Backend Trade-off

A client-side frontend deployed to **Cloudflare Workers** (e.g. `https://vibe-frontend.<account>.workers.dev`) executes in the user's browser:
- If the backend is on a private Tailnet (`https://vibe-copilot.<tailnet>.ts.net` or `100.x.y.z`), the browser on an external machine **cannot** resolve or route to it unless that device is also connected to the same Tailscale network.
- Modern browsers also enforce **Mixed Content** and **Private Network Access (PNA)** restrictions when a public HTTPS site attempts to fetch local or non-routable IP addresses.

To provide clean, secure communication, we support two production architectures:

---

### Topology A: Fully Private Tailnet (Recommended)

**Zero Public Internet Exposure.** Both the frontend and backend are served inside your private Tailscale network.

```
+-----------------------------------------------------------------------------------+
|                            User Tailnet Mesh Network                              |
|                                                                                   |
|  [ Owner Laptop / Phone ]  ===== Encrypted WireGuard =====> [ Oracle ARM64 VPS ]  |
|  (Connected to Tailscale)                                  (tag:vibe-server)      |
|                                                                    |              |
|                                                         Tailscale Serve:443       |
|                                                         (Terminates TLS via cert) |
|                                                                    |              |
|                                                                    v              |
|                                                         vibe-backend:3001         |
|                                                         (REST API & WS /ws)       |
+-----------------------------------------------------------------------------------+
```

- **Frontend Access**:
  - Option 1: Serve compiled frontend static files directly through the backend or via `tailscale serve`.
  - Option 2: Run the frontend locally (`npm run dev` on your laptop) and point `VITE_API_URL` to `https://vibe-copilot.<your-tailnet>.ts.net`.
- **Backend Binding**: Binds strictly to `127.0.0.1:3001` on the VPS host.
- **Firewall Policy**: Public ports 22 and 3001 are closed in UFW; only `tailscale0` is permitted.

---

### Topology B: Hybrid Zero Trust with Named Cloudflare Tunnel

For scenarios where the owner needs to access the Cloudflare Workers frontend from any browser without installing the Tailscale client application, while maintaining enterprise-grade Zero Trust protection.

```
[ Public Browser ]
       |
       | HTTPS (Public DNS)
       v
[ Cloudflare Edge ]
       |
       | Enforces Cloudflare Access (SSO / MFA / Service Token)
       v
[ Named Cloudflare Tunnel (cloudflared) ]
       |
       | Outbound TLS Connection (No open inbound ports)
       v
[ Oracle ARM64 VPS ]
       +-- 127.0.0.1:3001 (vibe-backend)
```

- **Requirements**:
  1. A custom domain on Cloudflare (e.g. `vibe.yourdomain.com`).
  2. A **Named Tunnel** created in Cloudflare Zero Trust dashboard (`cloudflared tunnel run --token <TUNNEL_TOKEN>`).
  3. A **Cloudflare Access Application** guarding `vibe.yourdomain.com` with authentication policies (Google Workspace, GitHub OAuth, or One-Time PIN email verification).
- **Backend Binding**: Binds strictly to `127.0.0.1:3001`. No inbound firewall ports required.

---

### Break-Glass Emergency Rescue

If you accidentally misconfigure UFW or the Tailscale daemon crashes while public port 22 is closed:

1. Log in to the [Oracle Cloud Console](https://cloud.oracle.com/).
2. Navigate to **Compute** > **Instances** > click your Vibe instance.
3. Scroll down on the left navigation to **Resources** > click **Console connection**.
4. Click **Launch Cloud Shell connection**.
5. Oracle provides an out-of-band Serial Console terminal directly connected to the kernel TTY.
6. Press `Enter` to access the login prompt, log in with your credentials, and restore connectivity:
   ```bash
   sudo ufw allow 22/tcp
   sudo systemctl restart tailscaled
   sudo systemctl restart docker
   ```

---

## 3. Tailscale Private Overlay Implementation

### Host Installation vs Docker Profile

| Feature | Host Installation (`install-host.sh`) | Docker Profile (`--profile tailscale`) |
| :--- | :--- | :--- |
| **Recommended For** | **Production VPS (Primary)** | Ephemeral / Container-only hosts |
| **Tailscale SSH** | Native host access (`ssh ubuntu@vibe-copilot`) | Container shell access only |
| **DNS Resolution** | Preserves VPS host resolver (`--accept-dns=false`) | Isolated inside container namespace |
| **Service Integration** | Runs as native systemd service (`tailscaled.service`) | Managed by Docker daemon |
| **Setup Script** | `sudo ./deployment/tailscale/install-host.sh` | `docker compose --profile tailscale up -d` |

### Running the Host Provisioner

```bash
# 1. Preview changes
sudo ./deployment/tailscale/install-host.sh --dry-run

# 2. Provision and connect node (with auth key)
sudo ./deployment/tailscale/install-host.sh -k "tskey-auth-xxxxx"

# 3. Provision and close public ports after confirming access
sudo ./deployment/tailscale/install-host.sh --close-public-ports
```

---

### Tailscale ACL Policy (HuJSON)

Copy the configuration from [deployment/tailscale/acl-policy.hujson](file:///c:/Users/Sirisha%20Rajana/Desktop/New%20folder/Test%20Automation/deployment/tailscale/acl-policy.hujson) into your [Tailscale Admin Access Controls](https://login.tailscale.com/admin/acls):

```jsonc
{
  "groups": {
    "group:owners": ["your-email@example.com"],
  },
  "tagOwners": {
    "tag:vibe-server": ["group:owners", "autogroup:admin"],
  },
  "acls": [
    // Ingress restricted to HTTPS port 443 only
    {
      "action": "accept",
      "src": ["group:owners", "autogroup:admin"],
      "dst": ["tag:vibe-server:443"],
    },
  ],
  "ssh": [
    // Tailscale SSH with Check Mode (periodic re-authentication required)
    {
      "action": "check",
      "src": ["group:owners", "autogroup:admin"],
      "dst": ["tag:vibe-server"],
      "users": ["ubuntu", "root", "autogroup:nonroot"],
      "checkPeriod": "12h",
    },
  ],
}
```

---

### Tailscale Serve HTTPS Termination & WebSockets

`tailscale serve` terminates TLS directly on the VPS using automated certificates issued by Let's Encrypt for your Tailnet MagicDNS domain.

To configure manually or inspect:
```bash
# Proxy port 443 to local Node.js backend
tailscale serve --bg --https=443 http://127.0.0.1:3001

# Inspect active serve mappings
tailscale serve status
```

> [!NOTE]
> Tailscale's built-in reverse proxy fully supports HTTP/1.1 `Upgrade: websocket` headers, ensuring the CDP live screencast frames on `/ws` stream with low latency.

---

## 4. VPS & Container Hardening

### Automated Hardening Script (`harden-vps.sh`)

Execute the idempotent hardening script located at [deployment/harden-vps.sh](file:///c:/Users/Sirisha%20Rajana/Desktop/New%20folder/Test%20Automation/deployment/harden-vps.sh):

```bash
# Preview what would be applied without modifying the host:
sudo ./deployment/harden-vps.sh --dry-run

# Apply all hardening configurations:
sudo ./deployment/harden-vps.sh
```

### Key Security Controls Applied

1. **SSH Lockdown** (`/etc/ssh/sshd_config.d/99-vps-hardening.conf`):
   - `PermitRootLogin no`
   - `PasswordAuthentication no`
   - `PubkeyAuthentication yes`
   - `MaxAuthTries 3`
   - Pre-flight validation ensures at least one key is present in `~/.ssh/authorized_keys` before applying.
2. **Firewall** (UFW & iptables):
   - Default deny on incoming and routed packets.
   - Clears OCI default iptables REJECT chains that conflict with Docker and UFW.
   - Whitelists WireGuard mesh interface `tailscale0`.
3. **Fail2ban** (`/etc/fail2ban/jail.local`):
   - 24-hour ban after 3 failed SSH authentication attempts within 10 minutes.
   - Whitelists localhost and the Tailscale CGNAT subnet (`100.64.0.0/10`).
4. **Unattended Security Patches** (`/etc/apt/apt.conf.d/50unattended-upgrades`):
   - Automatically downloads and applies security patches daily.
   - Configures automatic reboot window at 04:00 AM UTC if kernel patches require a reboot.
5. **Docker Daemon** (`/etc/docker/daemon.json`):
   - `"log-driver": "json-file"` with max 10MB x 3 files rotation.
   - `"no-new-privileges": true` enforced globally.
   - `"userland-proxy": false` to prevent docker-proxy from bypassing iptables filters.
   - `"live-restore": true` ensures containers stay alive during Docker engine upgrades.
6. **Kernel Sysctl Hardening** (`/etc/sysctl.d/99-vps-hardening.conf`):
   - SYN cookies enabled (`net.ipv4.tcp_syncookies = 1`).
   - Reverse path filtering enabled (`net.ipv4.conf.all.rp_filter = 1`).
   - ICMP redirects and source-routed packets disabled.
   - Kernel pointer leaks restricted (`kernel.kptr_restrict = 2`, `kernel.dmesg_restrict = 1`).
   - SUID core dumps disabled (`fs.suid_dumpable = 0`).
7. **Swap Space**:
   - 4GB swapfile allocated at `/swapfile` with `chmod 600` and `vm.swappiness = 10`.

---

### Compose Container Isolation & Seccomp

In [deployment/docker-compose.yml](file:///c:/Users/Sirisha%20Rajana/Desktop/New%20folder/Test%20Automation/deployment/docker-compose.yml):

- **Read-Only Root Filesystem**: `read_only: true` is configured for both `vibe-backend` and `vibe-laya`. Ephemeral writes are directed to memory-backed tmpfs (`/tmp`, `/run`, `/home/vibeuser/.cache`).
- **Capability Dropping**: `cap_drop: [ALL]` removes all 38+ Linux kernel capabilities from the container processes.
- **Privilege Escalation**: `security_opt: ["no-new-privileges:true"]` blocks `setuid` binaries inside containers.
- **Resource Constraints**:
  - `vibe-backend`: CPU limit `2.0`, RAM limit `3072M`, `pids_limit: 200` (prevents fork bombs from orphaned browser tabs).
  - `vibe-laya`: CPU limit `1.0`, RAM limit `1024M`, `pids_limit: 100`.
- **Network Segmentation**:
  - `vibe-internal`: Marked `internal: true`. The Laya Decision Service attaches **only** to this network. It cannot communicate with external internet hosts and cannot receive external ingress.
  - `vibe-external`: Bridge network allowing backend egress to Supabase, AI APIs, and social platforms.

#### Chromium Sandboxing & Custom Seccomp

Chromium in default container environments requires `--no-sandbox` because standard Docker seccomp profiles disallow user namespace creation (`clone` with `CLONE_NEWUSER`).

To run Chromium with full native sandboxing enabled:
1. Reference the custom profile at [deployment/seccomp-chrome.json](file:///c:/Users/Sirisha%20Rajana/Desktop/New%20folder/Test%20Automation/deployment/seccomp-chrome.json).
2. Add the seccomp argument to `deployment/docker-compose.yml` under `vibe-backend`:
   ```yaml
   security_opt:
     - no-new-privileges:true
     - seccomp:./deployment/seccomp-chrome.json
   ```
3. Omit `--no-sandbox` and `--disable-setuid-sandbox` from Chromium launch arguments.

---

## 5. Browser Profile Security & Data Protection

### Anatomy of `/app/browser-profile`

When Chromium runs persistently for Instagram and WhatsApp automation, it maintains active state in `vibe_browser_profile`:

- `Default/Network/Cookies`: SQLite database containing plaintext session cookies and authentication tokens.
- `Default/IndexedDB/`: IndexedDB storage holding WhatsApp Web session keys, device identity keys, and offline messages.
- `Default/Local Storage/leveldb/`: LevelDB databases with UI settings, authentication state, and cached credentials.

### Security Guarantees & Exclusions

> [!WARNING]
> Anyone who possesses a copy of `browser-profile` can impersonate your WhatsApp or Instagram account without needing your username, password, or 2FA device.

1. **Volume Permissions**: On the host, the directory is locked down to `chmod 700` owned by `vibeuser`.
2. **Backup Isolation**: Automated backups (`backup.sh`) **STRICTLY EXCLUDE** the `browser-profile` volume by default.
3. **Storage Encryption at Rest**:
   For multi-tenant or cloud VPS storage, enable full-disk encryption or encrypt the Docker volume partition using Linux Unified Key Setup (`LUKS` / `cryptsetup`):
   ```bash
   # Optional: Create encrypted loop volume for browser-profile
   dd if=/dev/zero of=/var/lib/vibe-profile.img bs=1M count=2048
   cryptsetup luksFormat /var/lib/vibe-profile.img
   cryptsetup open /var/lib/vibe-profile.img vibe_secure_profile
   mkfs.ext4 /dev/mapper/vibe_secure_profile
   mount /dev/mapper/vibe_secure_profile /var/lib/docker/volumes/vibe_browser_profile/_data
   ```

---

## 6. Encrypted Backups & Disaster Recovery

### Backup Execution & Defaults

The automated backup tool [deployment/backup.sh](file:///c:/Users/Sirisha%20Rajana/Desktop/New%20folder/Test%20Automation/deployment/backup.sh) takes an atomic snapshot of the `vibe_data` volume (SQLite databases, prompt rules, user configuration, JSON fallbacks) and encrypts it using `age` or `gpg`.

```bash
# 1. Preview backup without writing files
sudo ./deployment/backup.sh --dry-run

# 2. Run standard encrypted backup (retaining 14 days locally)
sudo ./deployment/backup.sh --output-dir /var/backups/vibe --retention-days 14

# 3. Encrypted backup with off-box sync via rclone
sudo ./deployment/backup.sh --rclone-target "b2:my-encrypted-backups/vibe"
```

To configure non-interactive automated encryption, add your public key or passphrase to `/etc/default/vibe-backup`:
```ini
AGE_RECIPIENT="age1ql3z7hjy54pw3hyww5ayyfg7zqgvc7w3j2elw8zmrj2kg5sfn9aqmcac8p"
# Or for symmetric passphrase:
# AGE_PASSPHRASE="your-secure-backup-passphrase"
```

---

### Systemd Timer Automation

Enable automated daily backups at 03:30 UTC:

```bash
sudo cp deployment/systemd/vibe-backup.service /etc/systemd/system/
sudo cp deployment/systemd/vibe-backup.timer /etc/systemd/system/

sudo systemctl daemon-reload
sudo systemctl enable --now vibe-backup.timer

# Verify timer status
sudo systemctl list-timers vibe-backup.timer
```

---

### Step-by-Step Restoration Verification

To test or restore a backup onto a clean VPS:

```bash
# 1. Decrypt the backup archive
# For age:
age -d -i ~/.age/key.txt -o restored_backup.tar.gz /var/backups/vibe/vibe_backup_20261107_033000Z.tar.gz.age
# For gpg:
gpg -d -o restored_backup.tar.gz /var/backups/vibe/vibe_backup_20261107_033000Z.tar.gz.gpg

# 2. Inspect archive integrity and contents
tar -ztvf restored_backup.tar.gz

# 3. Stop running services before restoring database files
sudo docker compose --env-file .env -f deployment/docker-compose.yml stop vibe-backend

# 4. Restore files into the vibe_data volume
sudo docker run --rm \
  -v vibe_data:/target \
  -v "$(pwd)":/backup \
  alpine:3.20 tar -xzf /backup/restored_backup.tar.gz -C /target

# 5. Restart services and verify healthcheck
sudo docker compose --env-file .env -f deployment/docker-compose.yml start vibe-backend
curl -f http://127.0.0.1:3001/api/health
```

---

## 7. Incident Response Runbook

Follow these steps immediately if you suspect unauthorized access, token leakage, or VPS compromise.

```
+-----------------------------------------------------------------------------------+
|                           INCIDENT RESPONSE TIMELINE                              |
|                                                                                   |
|  [T+00m] 1. CONTAINMENT    -> Stop containers, drop public traffic                |
|  [T+05m] 2. LOGOUT SESSIONS-> Revoke Instagram & WhatsApp from mobile apps        |
|  [T+15m] 3. KEY ROTATION   -> Rotate Supabase, AI, Vibe, and Tailscale keys      |
|  [T+30m] 4. SANITIZATION   -> Wipe browser-profile volume & local caches         |
|  [T+60m] 5. RE-DEPLOYMENT  -> Deploy onto clean OS shape with hardened baseline   |
+-----------------------------------------------------------------------------------+
```

### Phase 1: Immediate Containment

Stop the running stack immediately:
```bash
# Stop all containers and prevent auto-restart
sudo docker compose --env-file .env -f deployment/docker-compose.yml down -v --remove-orphans
sudo systemctl stop vibe-copilot.service

# If host is compromised, disconnect Tailscale
sudo tailscale down
```

### Phase 2: Session Revocation (Social Platforms)

Perform from your official mobile device:

1. **WhatsApp**:
   - Open WhatsApp on your phone > **Settings** > **Linked Devices**.
   - Review all linked browsers > Tap each session > Tap **Log Out**.
   - This instantly invalidates the encryption keys stored in the VPS `browser-profile`.
2. **Instagram**:
   - Open Instagram > **Settings and privacy** > **Accounts Center** > **Password and security** > **Where you're logged in**.
   - Select the VPS Linux/Chrome session > Tap **Log Out**.
   - Change your Instagram account password and enable two-factor authentication (TOTP).

### Phase 3: Credential Rotation

1. **Rotate VIBE_API_KEY**:
   Generate a new 64-character hexadecimal key and update `.env`:
   ```bash
   NEW_KEY=$(openssl rand -hex 32)
   sed -i "s/^VIBE_API_KEY=.*/VIBE_API_KEY=${NEW_KEY}/" .env
   ```
2. **Rotate Supabase Keys**:
   - Go to [Supabase Console](https://supabase.com/dashboard) > Project Settings > **API**.
   - Click **Reset service_role secret** and **Reset JWT secret**.
   - Update `SUPABASE_SERVICE_ROLE_KEY` in `.env`.
3. **Rotate AI Provider API Keys**:
   - Google AI Studio (Gemini): Invalidate and re-generate key.
   - OpenRouter / Anthropic: Delete old API keys and issue new ones.
4. **Tailscale**:
   - In Tailscale Admin Console, expire or revoke the node's key.

### Phase 4: Forensic Sanitization & Volume Wiping

Purge the persistent browser profile and sensitive temporary storage:
```bash
# Delete browser-profile Docker volume completely
sudo docker volume rm vibe_browser_profile -f

# Clean up host-level profile directories
sudo rm -rf ./browser-profile
sudo rm -rf /tmp/vibe*
```

---

## 8. Monitoring & Healthchecks

### Tailnet Uptime & Health Monitoring

Because the Vibe backend runs strictly on the private Tailnet (`tag:vibe-server`), external public ping services cannot reach it.

To monitor uptime securely:
1. **Self-Hosted Uptime Kuma** (or Prometheus):
   - Run an Uptime Kuma instance inside your Tailscale network (e.g. on a home server or secondary VPS).
   - Configure a monitor pointing to `https://vibe-copilot.<your-tailnet>.ts.net/api/health`.
   - Set check interval to 60 seconds with push notifications (Telegram, Discord, or Email).
2. **Local Systemd Watchdog**:
   `vibe-copilot.service` is configured with `RemainAfterExit=yes` and standard Docker healthcheck monitors:
   ```bash
   # Check container health status
   sudo docker compose --env-file .env -f deployment/docker-compose.yml ps

   # Inspect real-time healthcheck probe results
   sudo docker inspect --format='{{json .State.Health}}' vibe-copilot-backend | jq
   ```
3. **Fail2ban Monitoring**:
   Inspect active bans and intrusion attempts on the SSH port:
   ```bash
   sudo fail2ban-client status sshd
   ```
