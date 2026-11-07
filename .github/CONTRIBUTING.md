# Contributing to Vibe

Thank you for your interest in contributing to Vibe!

## Code of Conduct

We are committed to providing a welcoming, inclusive, and harassment-free environment for all contributors. Please treat everyone with respect and empathy.

## License

By contributing to this repository, you agree that your contributions will be licensed under the [GNU Affero General Public License v3.0 (AGPL-3.0)](../LICENSE), copyrighted by **kivitas**.

## Development Workflow

### Prerequisites
- **Node.js**: v22.14.0 or higher
- **npm**: v10+
- **Python**: 3.11+ (for `laya_service`)
- **Docker & Docker Compose** (for containerized deployments)

### Setup & Local Testing

1. **Install backend dependencies:**
   ```bash
   cd backend
   npm ci
   ```
2. **Run backend typechecks and tests:**
   ```bash
   npm run typecheck
   npm test
   ```
3. **Install frontend dependencies:**
   ```bash
   cd ../frontend
   npm ci
   ```
4. **Run frontend typechecks, linter, and tests:**
   ```bash
   npx tsc -b --noEmit
   npm run lint
   npm test
   ```

## Pull Request Guidelines

1. **Branch Naming**: Use descriptive prefixes like `feature/`, `fix/`, `docs/`, or `refactor/`.
2. **Tests**: All new features and bug fixes must include unit or integration tests (`npm test`).
3. **No Hardcoded Secrets**: Ensure that no API keys, private keys, or tokens are committed. Tests must use ephemeral temp directories or mock fixtures.
4. **Security Checklist**: Review and complete the checklist provided in the [Pull Request Template](pull_request_template.md).
