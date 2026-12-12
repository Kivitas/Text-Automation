# Documentation Index & Architecture Guide

Welcome to the comprehensive architecture, deployment, and security documentation for **Vibe Copilot**.

## Document Directory

| Document | Path | Focus Area |
| :--- | :--- | :--- |
| **System Overview & Quickstart** | [`README.md`](../README.md) | High-level features, local quickstart, and development. |
| **Data Security & Cryptography** | [`docs/DATA-SECURITY.md`](DATA-SECURITY.md) | Envelope encryption, retention policies, PII redaction, and Supabase RLS. |
| **VPS Hardening & Tailscale** | [`deployment/docs/VPS-SECURITY.md`](../deployment/docs/VPS-SECURITY.md) | Oracle ARM64 host hardening, Tailscale zero-trust private networking, and session isolation. |
| **Cloudflare Pipeline & Access** | [`deployment/cloudflare/README.md`](../deployment/cloudflare/README.md) | Named Cloudflare Tunnels, Zero Trust Access policies, WAF, and CSP headers. |
| **Database Schema & Migrations** | [`database/README.md`](../database/README.md) | Migration runbooks, single-owner isolation policies, and database triggers. |
| **Security Policy & Key Rotation**| [`SECURITY.md`](../SECURITY.md) | Vulnerability disclosure, provider key rotation checklists, and secrets policies. |
| **Contributing Guidelines** | [`.github/CONTRIBUTING.md`](../.github/CONTRIBUTING.md) | Pull request workflow, branch naming, and developer standards. |

---

## Architectural Topologies

Vibe supports two distinct network and hosting topologies depending on privacy requirements:

```
+-----------------------------------------------------------------------------------+
| TOPOLOGY A (Fully Private - Recommended)                                           |
|                                                                                   |
|  [ Owner Devices ]                                                                |
|         |                                                                         |
|    (Tailnet WireGuard)                                                            |
|         v                                                                         |
|  [ Oracle ARM VPS: tag:vibe-server ]                                              |
|      - Port 443: Tailscale Serve (HTTPS)                                          |
|      - Port 3001: 127.0.0.1 (No Public Ingress)                                   |
|      - Port 22: Tailscale SSH (Check Mode)                                        |
+-----------------------------------------------------------------------------------+

+-----------------------------------------------------------------------------------+
| TOPOLOGY B (Hybrid Zero Trust with Cloudflare Workers)                              |
|                                                                                   |
|  [ Client Browser ] ---> [ Cloudflare Workers: Frontend SPA ]                       |
|                                  |                                                |
|                             (Cloudflare Access / Zero Trust)                      |
|                                  v                                                |
|                     [ Named Cloudflare Tunnel ]                                   |
|                                  v                                                |
|                     [ Oracle ARM VPS: Port 3001 (127.0.0.1) ]                    |
+-----------------------------------------------------------------------------------+
```

---

## License Notice

Vibe is open-source software licensed under the **GNU Affero General Public License v3.0 (AGPL-3.0)**, copyrighted by **kivitas**.
See [`LICENSE`](../LICENSE) for complete terms.
