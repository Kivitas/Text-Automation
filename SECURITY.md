# Security Policy - Vibe Copilot

The Vibe team takes the security of our platform, automation infrastructure, and user data seriously. This document outlines our vulnerability disclosure process, supported versions, secrets management policy, and key rotation procedures.

---

## 1. Reporting a Vulnerability

If you discover a security vulnerability within Vibe Copilot, **please do not open a public GitHub issue.** Instead, report it privately following one of the methods below:

1. **GitHub Private Security Advisory (Recommended)**:
   Navigate to the **Security** tab of this repository, select **Advisories**, and click **Report a vulnerability**. This allows secure, private collaboration until a patch is released.
2. **Security Email**:
   Send an encrypted email to `security@vibe-copilot.internal` (replace with project security contact) with the subject `[SECURITY VULNERABILITY] <Component/Summary>`.

### What to Include
- Detailed description of the vulnerability and attack vector.
- Step-by-step reproduction instructions or Proof-of-Concept (PoC).
- Potential impact and affected components (`backend`, `frontend`, `laya_service`, `deployment`).
- Suggested remediation or patch if available.

### Response SLA & Disclosure Policy
- **Acknowledgment**: Within 48 hours of receipt.
- **Triage & Assessment**: Within 5 business days.
- **Remediation & Patch Target**: Critical vulnerabilities will be patched within 7–14 days.
- **Coordinated Disclosure**: We adhere to coordinated vulnerability disclosure. Please allow us reasonable time to release a patch before publicly disclosing details.

---

## 2. Supported Versions

Security updates and patches are actively provided for the following versions:

| Version | Supported          | Security Notes                                            |
|:--------|:-------------------|:----------------------------------------------------------|
| 1.0.x   | :white_check_mark: | Current active release branch; receives all security fixes|
| < 1.0.0 | :x:                | Legacy / pre-release versions unsupported                 |

---

## 3. Secrets Management & Isolation Policy

Vibe Copilot automates interactions across sensitive social platforms (Instagram, WhatsApp) and connects to cloud AI providers. Strict adherence to our secrets policy is mandatory for all contributors and operators.

### Core Rules
1. **Zero Hardcoded Secrets**: Under no circumstances should API keys, access tokens, passwords, private keys, or session tokens be committed to git repositories or hardcoded into source files.
2. **Environment Variable Injection**: All configuration secrets must be loaded via environment variables (`.env` file or container orchestrator secrets).
3. **Client vs. Server Secrets**:
   - Any variable prefixed with `VITE_` in the frontend will be embedded directly into client JavaScript bundles and viewable in browser dev tools.
   - Backend secrets (`VIBE_API_KEY`, AI provider keys, `SUPABASE_SERVICE_ROLE_KEY`) must **never** be prefixed with `VITE_` or exposed to the frontend bundle.
   - For end-user AI keys entered in the frontend, store them exclusively in browser `localStorage` or session memory, sending them only in encrypted request headers to the backend proxy.
4. **Browser Profile & Session Isolation**:
   - The `browser-profile/` directory contains active browser session cookies, IndexedDB state, and local credentials.
   - This directory must remain gitignored at all times and stored on an encrypted, access-restricted volume.
5. **Local Database Isolation**:
   - `backend/data/vibe_db.json` stores message logs, cached facts, and heuristics. It must remain gitignored in production.

---

## 4. Key Rotation Checklist

If a secret is leaked, compromised, or due for scheduled periodic rotation, execute the corresponding rotation checklist immediately:

### 4.1. Google Gemini API Key (`GEMINI_API_KEY`)
- [ ] Navigate to [Google AI Studio](https://aistudio.google.com/app/apikey).
- [ ] Generate a new API key with appropriate quota restrictions.
- [ ] Update the `.env` file on the deployment host:
  ```bash
  sed -i 's/^GEMINI_API_KEY=.*/GEMINI_API_KEY=AIzaSy.../' .env
  ```
- [ ] Restart the backend container: `docker compose restart vibe-backend`.
- [ ] Test AI generation via `/api/generate` or application health check.
- [ ] Return to Google AI Studio and delete the old API key.
- [ ] Inspect Google Cloud Audit Logs for anomalous requests during the exposure window.

### 4.2. OpenRouter API Key (`OPENROUTER_API_KEY`)
- [ ] Navigate to [OpenRouter Keys Dashboard](https://openrouter.ai/keys).
- [ ] Create a new key and assign appropriate credit limits.
- [ ] Update `.env` on the host:
  ```bash
  sed -i 's/^OPENROUTER_API_KEY=.*/OPENROUTER_API_KEY=sk-or-v1-.../' .env
  ```
- [ ] Restart the backend container: `docker compose restart vibe-backend`.
- [ ] Verify test requests against OpenRouter fallback endpoints.
- [ ] Revoke and delete the old API key on OpenRouter dashboard.

### 4.3. Anthropic Claude API Key (`ANTHROPIC_API_KEY`)
- [ ] Navigate to [Anthropic Console - API Keys](https://console.anthropic.com/settings/keys).
- [ ] Generate a new key and record the secret securely.
- [ ] Update `.env` on the deployment host:
  ```bash
  sed -i 's/^ANTHROPIC_API_KEY=.*/ANTHROPIC_API_KEY=sk-ant-api03-.../' .env
  ```
- [ ] Restart the backend container: `docker compose restart vibe-backend`.
- [ ] Confirm successful Claude completion responses in logs.
- [ ] Disable and delete the compromised Anthropic key in Console.

### 4.4. Supabase Service Role Key & JWTs (`SUPABASE_SERVICE_ROLE_KEY`)
> **WARNING**: The `service_role` key bypasses Row-Level Security (RLS). A leak represents full database administrative access.
- [ ] Navigate to **Project Settings** > **API** in the [Supabase Dashboard](https://supabase.com/dashboard).
- [ ] Under **JWT Settings**, generate a new JWT Secret (this will invalidate all existing tokens including anon and service_role).
- [ ] Copy the newly generated `service_role` key.
- [ ] Update `.env` on the deployment server:
  ```bash
  sed -i 's/^SUPABASE_SERVICE_ROLE_KEY=.*/SUPABASE_SERVICE_ROLE_KEY=ey.../' .env
  ```
- [ ] Update frontend `VITE_SUPABASE_ANON_KEY` if the client anon token was regenerated.
- [ ] Rebuild frontend and restart backend services:
  ```bash
  docker compose down && docker compose up -d
  ```
- [ ] Review Supabase access logs and database audit records for unauthorized queries.

### 4.5. Cloudflare Tunnel & API Tokens (`CLOUDFLARE_TUNNEL_TOKEN`)
- [ ] Open Cloudflare Zero Trust Dashboard > **Networks** > **Tunnels**.
- [ ] If using token-based authentication, rotate or recreate the tunnel connector token.
- [ ] If using API Tokens, open **User Profile** > **API Tokens**, revoke the existing token, and generate a scoped token with minimal permissions (e.g., DNS:Edit, Cloudflare Tunnel:Read).
- [ ] Update systemd service or Docker compose environment running `cloudflared`.
- [ ] Restart the tunnel agent: `sudo systemctl restart cloudflared`.
- [ ] Verify tunnel connectivity and SSL/TLS handshake.

### 4.6. Tailscale Auth Keys (`tskey-auth-`)
- [ ] Go to [Tailscale Admin Console - Keys](https://login.tailscale.com/admin/settings/keys).
- [ ] Revoke the exposed auth key immediately.
- [ ] Check connected machines list under **Machines**; if an unknown device joined, delete it and expire its node key.
- [ ] Generate a new pre-authenticated, single-use or ephemeral key with proper tags (e.g., `tag:vibe-server`).
- [ ] Re-authenticate the server node if required: `tailscale up --authkey=tskey-auth-...`.

### 4.7. Vibe Shared Secret API Key (`VIBE_API_KEY`)
- [ ] Generate a cryptographically secure 256-bit random key:
  ```bash
  openssl rand -hex 32
  ```
- [ ] Update host `.env` file:
  ```bash
  sed -i 's/^VIBE_API_KEY=.*/VIBE_API_KEY=<NEW_KEY>/' .env
  ```
- [ ] Restart backend container: `docker compose restart vibe-backend`.
- [ ] Update the API key in all client interfaces (Frontend Settings UI, remote client scripts).
- [ ] Check backend logs (`docker compose logs -f vibe-backend`) to verify all authorized clients reconnect successfully with 200 OK / WS 1000 status.

---

## 5. Security Scanning & Tooling

We enforce automated continuous security scanning in CI:
- **Gitleaks**: Runs on every pull request and push to check entire commit history for inadvertent secrets. Configured via `.gitleaks.toml`.
- **CodeQL**: Automated static analysis for JavaScript/TypeScript and Python to identify vulnerabilities (CWE/OWASP Top 10).
- **NPM Audit**: Fails CI if HIGH or CRITICAL severity vulnerabilities exist in dependencies.
- **Trivy**: Scans Docker container images and configuration files for CVEs. Suppressions may be documented in `.trivyignore` with justification.
- **SBOM Generation**: Produces CycloneDX Software Bill of Materials with each build for supply chain transparency.

CodeQL and Trivy filesystem reports are available as SARIF artifacts on the Security workflow run. To also publish those reports in the GitHub Security tab, enable code scanning for the repository and set its Actions variable `CODE_SCANNING_UPLOAD` to `true`.
