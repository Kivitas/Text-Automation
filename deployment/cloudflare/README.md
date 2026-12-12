# Cloudflare Production Deployment & Security Architecture Guide

This guide details the complete production architecture, security controls, and deployment automation for the **Vibe Social Communication Copilot** stack using Cloudflare's ecosystem:
- **Cloudflare Workers**: Static React SPA hosting with zero-trust headers and SPA routing.
- **Cloudflare Tunnel (`cloudflared`)**: Outbound-only tunnel connecting Cloudflare edge to the Oracle ARM VPS Docker backend without opening public inbound ports.
- **Cloudflare Access (Zero Trust)**: Identity-aware perimeter gating both API traffic and WebSocket screencast streams.
- **Cloudflare WAF & Edge Security**: Layer 7 DDoS mitigation, rate limiting, Bot Fight Mode, and Full (strict) TLS.

---

## Architecture Diagram

```
                        +---------------------------------------------+
                        |           Cloudflare Global Network         |
                        |                                             |
   User Browser ========> [Cloudflare Workers] (Static React SPA)       |
                        |   - /assets/* (immutable 1y cache)          |
                        |   - /* -> /index.html (200 SPA rewrite)     |
                        |   - Strict CSP (No unsafe-eval, strict origins)
                        |                                             |
                        | [Cloudflare Access & WAF]                   |
                        |   - Host: api.yourdomain.com                |
                        |   - Identity Policies (SSO / Service Token) |
                        |   - Rate Limiting (AI generation, messages) |
                        |   - Managed Bot Challenge & BIC             |
                        |   - Full (strict) TLS + HSTS                |
                        +----------------------+----------------------+
                                               |
                                     Outbound Tunnel (QUIC/HTTP2)
                                               |
                        +----------------------v----------------------+
                        |       Oracle Cloud ARM VPS (Docker)         |
                        |   [Zero Inbound Public Ports Open (ufw/firewall)]
                        |                                             |
                        |   +-------------------------------------+   |
                        |   | cloudflared (Named Tunnel Daemon)   |   |
                        |   +------------------+------------------+   |
                        |                      | internal network     |
                        |   +------------------v------------------+   |
                        |   | vibe-copilot-backend (:3001)        |   |
                        |   |  - Mandatory: X-Vibe-Api-Key        |   |
                        |   |  - /ws (Screencast / Telemetry)     |   |
                        |   |  - /api/* (REST API)                |   |
                        |   +------------------+------------------+   |
                        |                      |                      |
                        |   +------------------v------------------+   |
                        |   | vibe-laya-service (:8000)           |   |
                        |   |  - Laya System-1 Intent Matrix      |   |
                        |   +-------------------------------------+   |
                        +---------------------------------------------+
```

---

## 1. Cloudflare Workers Configuration

The frontend is an SPA built with Vite and React. It is deployed to Cloudflare Workers.

### Configuration files

- `frontend/wrangler.toml` names the Worker `vibe-frontend`, serves the `dist` assets, and enables single-page application fallback.
- `frontend/public/_headers` provides the static security and cache headers. The build incorporates the HTTPS origin from `VITE_BACKEND_URL` in the content security policy.
- The frontend build embeds `VITE_*` settings. Set the HTTPS backend URL at build time, and add the exact Worker URL to the backend `ALLOWED_ORIGINS`.

Build and deploy using `npm ci`, `npm run build`, and `npm run deploy` from `frontend`. Run `npm run deploy -- --dry-run` to validate a build without deployment. Deploy the Worker and verify it before switching an existing custom domain. See the [frontend guide](../../frontend/README.md) for setup.

### Caching Strategy
1. **SPA Entrypoint (`/*`)**:
   `Cache-Control: public, max-age=0, must-revalidate`
   Ensures that every browser request re-checks Cloudflare Edge for new index.html versions, guaranteeing atomic, instant deployments without cache pollution.
2. **Hashed Assets (`/assets/*`)**:
   `Cache-Control: public, max-age=31536000, immutable`
   Vite hashes all JS, CSS, and media bundles with unique content hashes. Cloudflare and client browsers cache these for 1 year.
3. **Static Icons / Manifests**:
   `Cache-Control: public, max-age=86400` (1 day cache).

---

## 2. Content Security Policy (CSP) Audit & Hardening

The base policy is configured in `frontend/public/_headers`. The build adds the `VITE_BACKEND_URL` HTTP and WebSocket origins. This example shows a build with `https://api.yourdomain.com`:

```http
Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' data: https://fonts.gstatic.com; img-src 'self' data: blob: https:; media-src 'none'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; connect-src 'self' https://*.supabase.co wss://*.supabase.co https://generativelanguage.googleapis.com https://openrouter.ai https://api.yourdomain.com wss://api.yourdomain.com http://localhost:3001 ws://localhost:3001 http://127.0.0.1:3001 ws://127.0.0.1:3001; upgrade-insecure-requests;
```

### Directive Breakdown
| Directive | Policy | Justification |
| :--- | :--- | :--- |
| `default-src` | `'self'` | Denies unlisted resource types by default. |
| `script-src` | `'self'` | **Strictly no `'unsafe-eval'`**. All dependencies bundle cleanly without dynamic `eval()`. |
| `style-src` | `'self' 'unsafe-inline' https://fonts.googleapis.com` | Allows Vite/Tailwind inline utility classes and Google Fonts stylesheet (`https://fonts.googleapis.com`). |
| `font-src` | `'self' data: https://fonts.gstatic.com` | Allows font binaries from Google Fonts (`fonts.gstatic.com`) loaded in `index.html`. |
| `img-src` | `'self' data: blob: https:` | Permits contact avatars, SVG icons, and live base64 JPEG screencast frames (`data:image/jpeg;base64,...`) streamed from Chromium. |
| `media-src` | `'none'` | No audio/video playback elements are required. |
| `object-src` | `'none'` | Completely disables Flash, Java, and legacy browser plugins. |
| `base-uri` | `'self'` | Prevents malicious `<base>` tag injection attacks. |
| `form-action` | `'self'` | Restricts form submission targets to the origin. |
| `frame-ancestors` | `'none'` | Prevents the dashboard from being embedded in any `<iframe>`, defeating clickjacking. (Paired with `X-Frame-Options: DENY`). |
| `connect-src` | Explicit origins (see below) | **Wildcards `https:` and `wss:` are removed**. Only explicitly authorized endpoints are permitted. |
| `upgrade-insecure-requests` | Enforced | Automatically elevates any accidental HTTP links to HTTPS. |

### Documented `connect-src` Endpoints
To prevent arbitrary data exfiltration, `connect-src` is restricted to:
- `'self'`: Cloudflare Workers assets and local relative endpoints.
- `https://*.supabase.co` & `wss://*.supabase.co`: Supabase REST API and Realtime WebSocket subscription channels.
- `https://generativelanguage.googleapis.com`: Allowed by the static policy. AI calls use the backend.
- `https://openrouter.ai`: Allowed by the static policy. AI calls use the backend.
- `https://api.yourdomain.com` & `wss://api.yourdomain.com`: An example Cloudflare Tunnel hostname. Set `VITE_BACKEND_URL` to your backend HTTPS origin when building so the generated headers include it.
- `http://localhost:3001` / `ws://localhost:3001` / `http://127.0.0.1:3001` / `ws://127.0.0.1:3001`: Allowed for local test suites and hybrid local development.

---

## 3. Cloudflare Tunnel (Named Tunnel) Setup

### Why Migrate from Quick Tunnel
The baseline `deployment/docker-compose.yml` provides an opt-in Quick Tunnel (`cloudflared tunnel --url http://vibe-backend:3001`). Quick tunnels generate ephemeral `*.trycloudflare.com` URLs with several critical vulnerabilities:
1. They are completely unauthenticated and public to anyone with the URL.
2. The URL changes every time the container restarts, breaking frontend configurations and CORS settings.
3. They cannot be placed behind Cloudflare Access policies, custom WAF rules, or rate limits.

### Production Named Tunnel Implementation
A named tunnel associates a fixed cryptographic identity with your Cloudflare Zero Trust account.

1. **Create the Tunnel**:
   ```bash
   cloudflared tunnel create vibe-production-tunnel
   ```
   Note the generated Tunnel ID (UUID) and credentials file.

2. **Route DNS**:
   ```bash
   cloudflared tunnel route dns vibe-production-tunnel api.yourdomain.com
   ```

3. **Deploy with Docker Compose**:
   Replace the `vibe-tunnel` definition with the configuration from `deployment/cloudflare/docker-compose.named-tunnel.example.yml`:
   ```yaml
   vibe-tunnel:
     image: cloudflare/cloudflared:2024.11.0
     container_name: vibe-cloudflare-tunnel
     restart: unless-stopped
     environment:
       - TUNNEL_TOKEN=${CLOUDFLARE_TUNNEL_TOKEN:?set CLOUDFLARE_TUNNEL_TOKEN}
     command: tunnel --no-autoupdate run
     depends_on:
       - vibe-backend
   ```

4. **Origin Request Settings (`tunnel-config.example.yml`)**:
   - `noTLSVerify: false`: Enforce strict TLS validation when connecting to internal HTTPS services.
   - `connectTimeout: 30s` & `tcpKeepAlive: 30s`: Prevents connection dropping during heavy automated Playwright browser tasks.
   - `keepAliveTimeout: 120s`: Essential for long-lived WebSocket screencast connections (`/ws`).
   - Catch-all rule: `- service: http_status:404` prevents route scanning against the tunnel daemon.

---

## 4. Origin Protection & Network Isolation

### Zero Inbound Ports
Because Cloudflare Tunnel establishes an **outbound-only encrypted connection** to Cloudflare edge nodes, the Oracle ARM VPS requires **NO open inbound ports** on its public network interface:
- Close ports `3001`, `8000`, `80`, and `443` on your Oracle Cloud Security List and Host Firewall (`ufw` / `iptables`).
- Bind `vibe-backend` and `vibe-laya` only to `127.0.0.1` or the internal Docker bridge network (`networks: [default]`).
- The VPS only requires outbound HTTPS access (port 443) to Cloudflare edge IPs.

### Authenticated Origin Pulls (AOP)
If direct HTTPS routing to an origin IP is ever required as a fallback:
- Enable **Authenticated Origin Pulls** in the Cloudflare Dashboard (**SSL/TLS -> Origin Server -> Authenticated Origin Pulls**).
- Install the Cloudflare client certificate on the origin Nginx/Caddy reverse proxy to verify that requests originate strictly from Cloudflare's edge.

---

## 5. Cloudflare Access (Zero Trust) Policy Guidance

Cloudflare Access acts as a reverse proxy authentication perimeter in front of `api.yourdomain.com`.

### 1. Access Application Configuration
- **Application Name**: `Vibe Copilot Backend API`
- **Application Domain**: `api.yourdomain.com`
- **Session Duration**: `24 Hours` (interactive), or cookie-based session for users.

### 2. Authentication Methods: User Login vs Service Tokens
The backend handles two distinct traffic flows:

#### A. Interactive User Traffic (Dashboard & Live Browser Screencast)
- Configure an **Access Policy** with action `Allow`.
- Include rule: `Emails ending in @yourcompany.com` or specific identity providers (Google Workspace, GitHub OAuth, or One-Time PIN).
- The user authenticates once in the browser; Cloudflare sets a secure, HTTP-only `CF_Authorization` cookie for `*.yourdomain.com`.

#### B. Headless & Service Automation (CI/CD, Webhooks, External Bots)
- Generate a **Service Token** in Zero Trust Dashboard (**Access -> Service Auth -> Service Tokens**):
  - Token Name: `vibe-automation-agent`
  - Generates: `CF-Access-Client-Id` and `CF-Access-Client-Secret`
- Add an Access Policy with action `Service Auth` matching the created service token.
- External automated scripts pass these credentials as HTTP headers:
  ```http
  CF-Access-Client-Id: <client-id>
  CF-Access-Client-Secret: <client-secret>
  ```

---

## 6. WebSocket Authentication & Browser Security

The frontend connects to `ws://.../ws` or `wss://.../ws` in `RemoteBrowserDrawer.tsx` to stream live Chromium screencast frames and browser automation telemetry.

### The Browser WebSocket Limitation & Risk
Standard browser JavaScript `new WebSocket(url)` **does not support setting custom HTTP headers** (such as `Authorization` or `X-Vibe-Api-Key`).

Consequently, applications often resort to query parameters:
```typescript
const ws = new WebSocket(`wss://api.yourdomain.com/ws?token=${vibeApiKey}`);
```
**Security Vulnerabilities of Token in Query Strings:**
1. **Server & Proxy Access Logs**: URLs with query parameters are logged in plaintext across edge routers, Cloudflare logs, load balancers, and reverse proxies.
2. **Browser History & Referrers**: Query parameters may leak into browser history or `Referer` headers if navigation occurs.
3. **Over-privileged Exposure**: Passing the master `VIBE_API_KEY` over the URL exposes the core system secret to interception.

### Recommended Dual-Authentication Model
1. **Cloudflare Access Cookie Authentication (Zero Trust Layer)**:
   Because the WebSocket connection is initiated from the same apex domain (`yourdomain.com`), the browser automatically attaches the `CF_Authorization` session cookie during the HTTP Upgrade handshake. Cloudflare Access verifies this cookie at the edge before allowing the WebSocket upgrade.
2. **Short-Lived Ephemeral WebSocket Tickets (Application Layer)**:
   Instead of passing the master `VIBE_API_KEY` in query parameters:
   - Frontend makes an authenticated POST request with `X-Vibe-Api-Key`:
     `POST /api/auth/ws-ticket`
   - Backend issues a cryptographically random, single-use ticket valid for 60 seconds (stored in Redis or memory with TTL).
   - Frontend opens the WebSocket connection using the single-use ticket:
     `new WebSocket("wss://api.yourdomain.com/ws?ticket=temp_tok_84f9...")`
   - Backend invalidates the ticket immediately upon connection.

---

## 7. Defense in Depth: Mandatory Backend `VIBE_API_KEY`

Cloudflare Access provides identity verification at the network edge, but the backend must **never assume incoming requests are inherently trusted**.

**The backend `VIBE_API_KEY` (validated via `X-Vibe-Api-Key`) remains mandatory in production:**
- **Zero Trust Isolation**: If an Access policy rule is accidentally relaxed or misconfigured, the backend API key prevents unauthorized access.
- **Internal Threat Mitigation**: Protects against lateral movement within the Docker bridge network or VPS local environment.
- **Multi-Tenant / Service Separation**: Allows separating access permissions between the frontend, Laya microservice, and third-party cron runners.

---

## 8. Edge Security, WAF & Rate Limiting

### DNS Configuration
- Ensure the DNS CNAME record for `api.yourdomain.com` is set to **Proxied (Orange Cloud)**. Direct / unproxied DNS bypasses all WAF, Access, and DDoS protections.

### SSL/TLS Configuration
- **SSL/TLS Encryption Mode**: Set to **Full (strict)**.
  Ensures end-to-end encryption from user to Cloudflare, and from Cloudflare to the tunnel daemon, with full certificate chain validation.
- **HTTP Strict Transport Security (HSTS)**:
  - Status: Enabled
  - Max Age: `31536000` (1 year)
  - Include subdomains: `true`
  - Preload: `true`

### Cloudflare WAF Custom Rules
See `deployment/cloudflare/waf-rules.example.json` for ready-to-import rule definitions:
1. **Bypass Protection**: Block any request directly attempting to access `api.yourdomain.com` that lacks either a valid `CF_Authorization` cookie or `CF-Access-Client-Id` header.
2. **Threat Score Challenge**: Challenge any request where `cf.threat_score > 15` or `cf.bot_management.score < 20`.
3. **Vulnerability Scanner Ban**: Block common attack signatures (e.g. `sqlmap`, `nikto`, empty user agents).

### Rate Limiting Rules
Protect costly backend and AI resources:
- `/api/suggest/*` & `/api/reports/*`: Max 30 requests per minute per IP (mitigates LLM token depletion and high compute load).
- `/api/messages/*`: Max 60 requests per minute per IP (prevents automated messaging loops and anti-ban triggers).
- `/api/rules/*` (POST/PUT/DELETE): Max 20 requests per minute per IP (prevents heuristic tampering).

### Bot Fight Mode & Browser Integrity Check
- **Bot Fight Mode**: Enable in **Security -> Bots** to automatically challenge malicious scrapers and headless bots before they hit your tunnel.
- **Browser Integrity Check (BIC)**: Enable in **Security -> Settings** to evaluate browser HTTP headers and reputations.
- **Cloudflare Turnstile (Optional)**: For public onboarding or login forms, integrate Turnstile to block CAPTCHA-solving farms without friction for real users.

### Security Contact (`security.txt`)
Deploy `deployment/cloudflare/security.txt` to `frontend/public/.well-known/security.txt` per RFC 9116 so responsible security researchers can disclose vulnerabilities safely.

---

## 9. GitHub Actions CI/CD Deployment

The deployment workflow is defined in `.github/workflows/deploy-frontend.yml`.

The workflow builds the frontend for each pull request and runs a credential-free Wrangler dry run. A manual dispatch on `main` deploys the Worker through the GitHub `production` environment. Main pushes and non-main dispatches run the dry run.

Configure these environment secrets and variables in GitHub:

- `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` secrets. Scope the token to Workers Scripts Edit for the target account.
- `VITE_BACKEND_URL` variable with the HTTPS backend origin. Optional `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` variables are public client settings.

For an existing Supabase deployment, apply outstanding database migrations in order, including `20261107000006_queue_mirror.sql`, `20261107000007_delivery_uncertain.sql`, and `20261107000008_ai_provider_settings.sql` before starting the updated backend on the VPS. Follow the [database guide](../../database/README.md). The backend, Chromium browser, and optional Laya service continue running on the VPS.

After deploying the Worker, add its exact origin to the backend `ALLOWED_ORIGINS`, verify API and WebSocket connectivity, and then move an existing custom domain if desired. An existing Pages project requires its own removal after the migration has been verified.

---

## 10. Secrets Handling & Frontend Findings

### Critical Principle: `VITE_` Environment Variables Are Public
Any variable prefixed with `VITE_` in Vite projects is **statically replaced at build time** into the client JavaScript bundle.
- **NEVER** place `VIBE_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, `OPENROUTER_API_KEY`, or `ANTHROPIC_API_KEY` into `.env` files prefixed with `VITE_`.
- Anyone inspecting DevTools -> Sources can view these keys in seconds.

---

### AI credentials and chat

Enter provider credentials in Settings or configure them in the VPS backend environment. Provider keys must not be added to Worker build variables. The browser sends AI Chat requests to the authenticated backend, which forwards prompts and conversation history to the selected provider. Recent chat history stays in frontend memory until a page reload or New chat. The backend does not persist AI Chat history. Cloud providers process the text they receive under their own policies. Ollama keeps inference on its configured instance.
