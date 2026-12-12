# Vibe Database Architecture & Security Model

This directory contains the database schema, security migrations, and configuration runbooks for **Vibe (Social Communication Copilot)** on PostgreSQL 15+ / Supabase.

---

## 1. Executive Summary: Single-Owner Security Architecture

Vibe is designed as a private, high-leverage personal assistant running on an isolated Oracle Cloud ARM64 VPS or local workstation. It processes personal communication histories, relationship contexts, and third-party AI provider credentials.

### Previous Vulnerability Audit
In previous iterations, the database schema granted blanket access:
```sql
-- INSECURE LEGACY PATTERN:
CREATE POLICY "Allow authenticated access on contacts" ON contacts
    FOR ALL TO authenticated, service_role
    USING (true) WITH CHECK (true);
```
Under this policy, **any user who registered or acquired a JWT token could read, modify, and delete all chat logs, contacts, and third-party API keys**.

### Remediated Security Architecture
1. **Single-Owner RLS Scoping:** Every user-facing table now contains an `owner_id UUID DEFAULT auth.uid()`. Policies enforce `auth.uid() = owner_id` for all `authenticated` operations.
2. **Forced RLS:** `FORCE ROW LEVEL SECURITY` is applied to every table, ensuring that even table owners cannot bypass policies.
3. **Total Anonymous Lockdown:** All permissions on tables, routines, sequences, and the `public` schema are revoked from `anon` and `public`. The anon key exposes **zero** readable or writable tables.
4. **search_path Protection (CWE-426):** All stored procedures and triggers set `search_path = public, pg_temp` to eliminate privilege escalation vectors.
5. **Append-Only Audit Logs:** `audit_logs` grants `SELECT` and `INSERT` to the owner, but **no `UPDATE` or `DELETE`** policies. A database trigger raises an exception if any update is attempted. Only the backend `service_role` may purge entries that exceed the data retention window.
6. **Application-Layer Envelope Encryption:** API keys are never stored in plaintext. They are encrypted using `secretBox.ts` (AES-256-GCM) with key rotation before writing to the database.

---

## 2. Encryption Strategy: Application Envelope vs Supabase Vault

We evaluated two architectural approaches for securing third-party API keys (`gemini_api_key`, `openrouter_api_key`, `anthropic_api_key`):

| Evaluation Criteria | Application-Layer Envelope Encryption (`secretBox.ts`) | Supabase Vault (`vault.secrets`) |
| :--- | :--- | :--- |
| **Zero-Knowledge from DB** | **Yes:** Database admins and DB backups cannot decrypt keys without VPS `VIBE_DATA_KEY`. | **No:** Stored in database tables and decrypted via DB functions. |
| **Multi-Store Parity** | **Yes:** Same envelope format (`v1:...`) works on both Supabase Cloud and local `vibe_db.json`. | **No:** Tightly coupled to PostgreSQL; cannot be used for local JSON storage. |
| **Portability & Self-Hosting**| **Yes:** Zero native dependency; runs anywhere Node.js runs. | **No:** Requires `pg_sodium` C extension and server-side key management. |
| **Key Rotation** | **Yes:** Seamless multi-key keyring with no DB restarts or schema locks. | **Complex:** Requires database re-encryption transactions and migration scripts. |

### Decision
Vibe standardizes on **Application-Layer Envelope Encryption** using `secretBox.ts`:
- **Envelope Format:** `v1:<keyId>:<ivBase64>:<tagBase64>:<ciphertextBase64>`
- **Cipher:** AES-256-GCM with 96-bit random IV and 128-bit authentication tag.
- **AAD Binding:** Version and Key ID are cryptographically bound to prevent key-swapping attacks.

---

## 3. Database Schema Overview

```mermaid
erDiagram
    CONTACTS ||--o{ MESSAGES : "has many (CASCADE)"
    CONTACTS ||--o{ SUGGESTIONS : "has many (CASCADE)"
    CONTACTS ||--o{ MEMORY_FACTS : "has many (CASCADE)"
    CONTACTS ||--o{ CONTACT_REPORTS : "has many (CASCADE)"
    CONTACTS ||--o{ AUDIT_LOGS : "references (SET NULL)"
    MESSAGES ||--o{ SUGGESTIONS : "incoming trigger"

    CONTACTS {
        uuid id PK
        uuid owner_id
        text name
        text platform
        text current_relationship
        text desired_relationship
        jsonb tone
        jsonb personality
        text automation_mode
        timestamptz updated_at
    }

    MESSAGES {
        uuid id PK
        uuid owner_id
        uuid contact_id FK
        text platform
        text sender
        text text
        timestamptz timestamp
        text status
    }

    SUGGESTIONS {
        uuid id PK
        uuid owner_id
        uuid contact_id FK
        uuid incoming_message_id FK
        jsonb options
        integer chosen_option_index
        text edited_final_text
    }

    SYSTEM_SETTINGS {
        text id PK
        uuid owner_id
        text preferred_provider
        text gemini_api_key_ciphertext
        text openrouter_api_key_ciphertext
        text anthropic_api_key_ciphertext
        varchar encryption_key_id
    }

    AUDIT_LOGS {
        uuid id PK
        uuid owner_id
        uuid contact_id FK
        varchar platform
        varchar action
        text details
        text message_preview
        jsonb metadata
        timestamptz created_at
    }
```

### Cascade Deletion & Right-to-Erasure
When a contact is deleted (`DELETE FROM contacts WHERE id = $1`):
- All corresponding `messages` are deleted immediately via `ON DELETE CASCADE`.
- All `memory_facts` are deleted immediately via `ON DELETE CASCADE`.
- All `suggestions` are deleted immediately via `ON DELETE CASCADE`.
- All `contact_reports` are deleted immediately via `ON DELETE CASCADE`.
- In `audit_logs`, the `contact_id` is set to `NULL` (`ON DELETE SET NULL`) while the log message is scrubbed of PII by the retention engine.

---

## 4. Migration Runbook

All migrations are located in `database/migrations/` and are fully idempotent.

### Migration Sequence
1. **`20261107000001_security_hardening.sql`**:
   - Adds `owner_id UUID DEFAULT auth.uid()` across all tables.
   - Creates retention performance indexes on `messages(timestamp DESC)`, `audit_logs(created_at DESC)`, and `suggestions(created_at DESC)`.
   - Attaches CHECK constraints enforcing valid platforms, relationship stages, status enums, and string length bounds.
   - Attaches `handle_updated_at()` trigger with hardened `search_path`.
   - Installs immutability trigger on `audit_logs`.

2. **`20261107000002_api_keys_encryption.sql`**:
   - Adds `gemini_api_key_ciphertext`, `openrouter_api_key_ciphertext`, `anthropic_api_key_ciphertext`, and `encryption_key_id` to `system_settings`.
   - Deprecates legacy plaintext columns by renaming them with a `_deprecated` suffix.
   - Provides safe backwards-compatibility view `system_settings_safe`.

3. **`20261107000003_rls_single_owner_policies.sql`**:
   - Drops all legacy `USING(true)` policies.
   - Enables and forces Row-Level Security (`FORCE ROW LEVEL SECURITY`) across all tables.
   - Restricts all `authenticated` queries to `auth.uid() = owner_id`.
   - Enforces append-only access on `audit_logs` (no `UPDATE` or `DELETE` for authenticated users).
   - Creates explicit full-access policies for `service_role`.
   - Revokes all permissions from `anon` and `public`.

4. **`20261107000004_schema_drift_and_rls_fix.sql`** updates the settings policies and fills schema gaps.
5. **`20261107000005_queue_watcher_and_emergency_stop.sql`** creates the queue mirror and watcher tables and adds the emergency stop setting.
6. **`20261107000006_queue_mirror.sql`** adds the paused-reply reason and installs the service-role-only queue reconciliation function.
7. **`20261107000007_delivery_uncertain.sql`** adds a delivery status for outgoing messages whose outcome needs review.
8. **`20261107000008_ai_provider_settings.sql`** adds encrypted provider credentials and AI configuration settings.

### Applying Migrations via Supabase CLI
```bash
# Link to your Supabase project (if not linked)
npx supabase link --project-ref <your-project-id>

# Run migrations
npx supabase db push
```

### Applying Migrations via Supabase Dashboard SQL Editor
Copy and run each migration in numerical sequence:
1. `database/migrations/20261107000001_security_hardening.sql`
2. `database/migrations/20261107000002_api_keys_encryption.sql`
3. `database/migrations/20261107000003_rls_single_owner_policies.sql`
4. `database/migrations/20261107000004_schema_drift_and_rls_fix.sql`
5. `database/migrations/20261107000005_queue_watcher_and_emergency_stop.sql`
6. `database/migrations/20261107000006_queue_mirror.sql`
7. `database/migrations/20261107000007_delivery_uncertain.sql`
8. `database/migrations/20261107000008_ai_provider_settings.sql`

---

## 5. Supabase Project Hardening Checklist

| Security Setting | Supabase Dashboard Location | Recommended Value |
| :--- | :--- | :--- |
| **Disable Open Signups** | Authentication -> Providers -> Email | **OFF** (Turn off immediately after creating the single owner account) |
| **Enforce MFA / TOTP** | Authentication -> Settings -> Multi-Factor | **Enforced** (Authenticator App / TOTP) |
| **OTP Expiry** | Authentication -> Settings -> OTP Expiry | **300 seconds** (5 minutes) |
| **Network IP Allowlist** | Project Settings -> Database -> Network Restrictions | **Restricted to Oracle VPS Public IP** |
| **Enforce SSL** | Project Settings -> Database -> SSL Enforcement | **ON** |
| **Point-in-Time Recovery** | Project Settings -> Database -> Backups | **Enabled (PITR)** |
| **Storage Buckets** | Storage -> Configuration | **No public buckets** |
| **Service Role Secret** | Project Settings -> API -> service_role secret | **Never commit to Git; backend VPS only** |


---

## 6. Orchestrator Integration & Cryptographic Storage Parity

Following the database security migrations, the storage layer (`LocalStore`, `SupabaseStore`, and `ResilientDatabaseClient`) implements application-layer cryptographic protections and data lifecycle management:

### 6.1 Application-Layer Envelope Encryption (`secretBox.ts`)
- **Key Storage:** Third-party LLM API keys for configured cloud providers are encrypted before writing to disk (`vibe_db.json`) or Supabase (`system_settings.*_ciphertext` columns).
- **Format:** AES-256-GCM envelope `v1:<keyId>:<ivBase64>:<tagBase64>:<ciphertextBase64>`.
- **Key Identifier:** Writes include `encryption_key_id` identifying the active cryptographic key.
- **Tolerant Plaintext Migration:** Existing legacy plaintext entries are transparently decrypted on load and automatically re-encrypted using the active key on the subsequent save cycle.
- **Fail-Closed Semantics:** In production (`NODE_ENV=production`), missing cryptographic keys (`VIBE_DATA_KEY`) immediately abort execution. In local test/dev environments, passthrough fallback is permitted when no key is set.
- **File System Permissions:** On POSIX operating systems, `vibe_db.json` is restricted to `0600` and the data directory to `0700`.

### 6.2 Single-Owner RLS Alignment (`SUPABASE_OWNER_ID`)
- **Service Role RLS Context:** Supabase backend calls made via the `service_role` key run with elevated permissions where `auth.uid()` evaluates to `NULL`.
- **Explicit `owner_id` Assignment:** Inserts across user tables (`contacts`, `messages`, `suggestions`, `heuristic_rules`, `memory_facts`, `contact_reports`, `system_settings`, `personality_presets`, `audit_logs`) explicitly set `owner_id` from the `SUPABASE_OWNER_ID` environment variable.
- **Frontend Interoperability:** This guarantees that when the authenticated owner logs in via the Cloudflare Workers frontend, all data created by the backend automator is visible under the single-owner RLS policy `auth.uid() = owner_id`.

### 6.3 Right-to-Erasure (GDPR / DPDP Contact Deletion Cascade)
- Invoking `deleteContact(contactId)` executes a cascading wipe across all associated data assets:
  - `messages` (chat transcripts with non-user third parties)
  - `suggestions` (ephemeral candidate replies and decision matrices)
  - `memory_facts` (extracted personal preferences, stories, and details)
  - `contact_reports` (aggregated metrics and emotional narratives)
  - `audit_logs` (forensic audit records associated with the contact)
  - `pendingQueue` (any scheduled or queued auto-replies)
- Implemented atomically in both `LocalStore` and `SupabaseStore`.

### 6.4 Queue Recovery and Backups

The backend recovers queued replies from `$VIBE_DATA_DIR/vibe_db.json` in both local and Supabase modes. Run one backend instance per queue and keep its data directory on a persistent volume. Docker Compose mounts `vibe_data` at `/app/data`. Include that volume and its encryption key in your backup and recovery procedure. Review the queue before starting automation from a restored backup since the snapshot may predate sends that already happened.

Apply the queue mirror migration before upgrading a Supabase-backed deployment. The backend sends snapshots in order, retries transient failures, and atomically reconciles the rows for `SUPABASE_OWNER_ID` in `queued_auto_replies`. The mirror is for inspection. After a restart, the backend resumes eligible pending replies from disk and displays interrupted sends as paused with an unconfirmed delivery status for manual review.

### 6.5 Automated Data Retention Pruning
- Managed by `backend/src/utils/retentionWorker.ts` with unref'd daily background interval timers.
- Storage stores implement `purgeOlderThan(table, cutoffIso)`:
  - Expired messages purged beyond retention window (`RETENTION_DAYS_MESSAGES`, default 180 days).
  - Ephemeral suggestions purged beyond retention window (`RETENTION_DAYS_SUGGESTIONS`, default 30 days).
  - Forensic audit logs purged beyond retention window (`RETENTION_DAYS_AUDIT`, default 365 days).
- Forensic log details undergo automatic PII redaction (`redactPii`, `redactPiiObject`) before persistence.
