## Summary of Changes

Provide a brief description of the purpose, background, and approach of this PR.

## Type of Change

- [ ] 🐛 Bug fix (non-breaking change fixing an issue)
- [ ] ✨ New feature (non-breaking change adding functionality)
- [ ] 🔒 Security fix / hardening
- [ ] ♻️ Refactoring / Code cleanup
- [ ] 📝 Documentation update
- [ ] 📦 Dependency update
- [ ] 🚀 CI/CD or Deployment changes

## Affected Components

- [ ] Backend (`/backend`)
- [ ] Frontend (`/frontend`)
- [ ] Laya Microservice (`/laya_service`)
- [ ] Deployment / Docker (`/deployment`)
- [ ] Shared schemas (`/shared`)
- [ ] Workflows & Tooling (`.github/`)

---

## 🔒 Security Checklist

Please verify and check each item prior to submitting for review:

- [ ] **No Hardcoded Secrets**: No credentials, API keys, tokens, session cookies, or private certificates are hardcoded or present in the commit diff/history.
- [ ] **Placeholder Verification**: Any new environment variables added to `.env.example` contain strictly dummy placeholder values.
- [ ] **Logging Sanitization**: Sensitive runtime values (tokens, passwords, cookies, PII, raw chat transcripts) are redacted and never printed to server logs or browser consoles.
- [ ] **Input Validation & Sanitization**: All incoming data from REST API endpoints and WebSocket messages is strictly typed, bounds-checked, and validated against injection/malformed payloads.
- [ ] **Authentication & Access Control**: Protected routes and WebSocket connections properly enforce `VIBE_API_KEY` verification.
- [ ] **CORS & Origin Restriction**: Web service endpoints properly validate `Origin` against `ALLOWED_ORIGINS`.
- [ ] **Dependency Safety**: New or updated packages have been audited (`npm audit`, pip) for known CVEs with zero HIGH/CRITICAL unaddressed vulnerabilities.
- [ ] **Automated CI Checks**: All CI pipelines and security scans (`gitleaks`, `CodeQL`, `npm audit`, `trivy`) succeed.

---

## Testing Performed

- [ ] Unit tests added / updated and passing (`npm test`, `pytest`)
- [ ] Integration testing completed locally or in container
- [ ] Docker build passes (`docker build -f deployment/Dockerfile .`)
- [ ] Manual verification steps documented:

## Related Issues / Tickets

Closes #
