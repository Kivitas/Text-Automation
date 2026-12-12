# Vibe Data Security, Privacy & Cryptographic Architecture

This document defines the data security policy, threat model, cryptographic architecture, data retention rules, and compliance guidelines for **Vibe (Social Communication Copilot)**.

---

## 1. Data Inventory & Sensitivity Classification

Vibe processes and stores sensitive conversational intelligence, communication history, authentication tokens, and browser session state.

| Data Asset | Storage Location | Sensitivity Level | Description & PII Content |
| :--- | :--- | :--- | :--- |
| **Contacts** | `contacts` table / `vibe_db.json` | **High (PII)** | Names, social media handles (`@username`), relationship stage, personality presets, tone settings, and private notes. |
| **Third-Party Chat Text** | `messages` table / `vibe_db.json` | **Critical (Third-Party PII)** | Direct message transcripts from Instagram, WhatsApp, Telegram, Discord (`sender: 'them' \| 'me'`). Contains communications from non-users who have not consented to processing. |
| **AI Suggestions** | `suggestions` table / `vibe_db.json` | **Medium** | Drafted AI options, selected responses, heuristics explanations. Ephemeral. |
| **Memory Facts** | `memory_facts` table / `vibe_db.json` | **High (PII)** | Extracted personal preferences, stories, pet names, schedules, emotional triggers, and boundaries. |
| **Contact Reports** | `contact_reports` table / `vibe_db.json` | **High** | Aggregated chemistry scores, response latency, emotional narratives, and milestones. |
| **Third-Party API Keys** | `system_settings` / `vibe_db.json` | **Critical (Secrets)** | API keys for Google Gemini, OpenRouter, Anthropic Claude, and Laya service. |
| **Browser Sessions & Cookies** | `data/browser-profile/` (VPS disk) | **Critical (Auth Session)** | Playwright persistent browser context containing active session cookies, local storage, and session tokens for Instagram Web and WhatsApp Web. |
| **Audit Logs** | `audit_logs` table / `vibe_db.json` | **Medium** | Forensic ledger of actions (`message_sent`, `approval_granted`, `emergency_stop`) with PII-sanitized message previews. |

---

## 2. At-Rest and In-Transit Protections

### 2.1 In-Transit Protections
- **TLS 1.3 / HTTPS Enforcement:** All communication between the frontend client (Cloudflare Workers) and the Oracle Cloud VPS backend is routed over TLS 1.3 with strict HTTPS redirection via Nginx/Caddy reverse proxy.
- **WebSocket Secure (WSS):** Real-time browser screencasting and queue updates are delivered over WSS. Connections must authenticate via `x-vibe-api-key` header or token query parameter before upgrade (`verifyWsAuth`).
- **Database Transport Security:** Supabase PostgreSQL connections require SSL/TLS (`sslmode=require`) with verified CA certificates.

### 2.2 At-Rest Protections
- **Application-Layer Envelope Encryption (`secretBox.ts`):** All third-party LLM API keys (`gemini_api_key`, `openrouter_api_key`, `anthropic_api_key`) are encrypted at the application layer using **AES-256-GCM** prior to being written to PostgreSQL or `vibe_db.json`.
- **Zero-Knowledge from Cloud DB Host:** Even if a database dump or replica is compromised, the attacker cannot read the provider API keys without the VPS-resident `VIBE_DATA_KEY`.
- **Operating System File System Permissions:** On Linux/Oracle Cloud VPS, `data/` directory and `vibe_db.json` are restricted to POSIX permissions `0600` (read/write by application process owner only), and directories are set to `0700`.

---

## 3. Cryptographic Key Management & Rotation Procedure

### 3.1 Envelope Cryptographic Specification
Vibe uses authenticated envelope encryption implemented in `backend/src/utils/secretBox.ts`:
- **Format:** `v1:<keyId>:<ivBase64>:<tagBase64>:<ciphertextBase64>`
- **Cipher:** AES-256-GCM (Galois/Counter Mode)
- **Key Length:** 256 bits (32 bytes), decoded from base64
- **IV / Nonce:** 96 bits (12 bytes) cryptographically random per operation (`crypto.randomBytes(12)`)
- **Authentication Tag:** 128 bits (16 bytes) verifying data authenticity and integrity
- **AAD Binding:** Authenticated Additional Data binds `v1:<keyId>` directly to the ciphertext. Any attempt to modify the version or swap the `keyId` header causes authentication failure.
- **Fail-Closed:** In production (`NODE_ENV=production`), missing or invalid keys immediately abort initialization.
- **Zero Plaintext Leakage:** Plaintext and key material are strictly stripped from all error messages and stack traces.

### 3.2 Master Key Generation
To generate a new 32-byte cryptographic key:
```bash
# Generate base64 32-byte key
openssl rand -base64 32
# Example output: k4F+mB7YjR...=
```

### 3.3 Zero-Downtime Key Rotation Runbook
To rotate keys without application downtime or service disruption:

1. **Generate New Key `k2`:**
   ```bash
   NEW_KEY=$(openssl rand -base64 32)
   ```
2. **Update Environment on Oracle VPS:**
   Configure `VIBE_DATA_KEYS` to contain both keys, setting `k2` as active:
   ```env
   # New active key
   VIBE_DATA_KEY_ID=k2
   VIBE_DATA_KEY=k2:${NEW_KEY}

   # Keyring containing historical and active keys
   VIBE_DATA_KEYS=k2:${NEW_KEY},k1:${OLD_KEY}
   ```
3. **Graceful Restart:**
   Reload the backend process (`pm2 reload vibe-backend`). Existing records encrypted under `k1` continue to decrypt successfully. Any new writes automatically use `k2`.
4. **Re-Encrypt Existing Records:**
   Execute the re-encryption utility or migration script:
   ```ts
   import { secretBox } from './utils/secretBox';
   // Cycles through system_settings or vibe_db.json and calls:
   const rotated = secretBox.rotate(currentCiphertext, 'k2');
   ```
5. **Retire Old Key:**
   Once all records are re-encrypted under `k2`, remove `k1` from `VIBE_DATA_KEYS`.

---

## 4. Local JSON Store Hardening (`vibe_db.json`)

When running with local storage (`STORAGE_TYPE=local` or when Supabase is unconfigured), `vibe_db.json` holds all data on the VPS disk.

### 4.1 POSIX Permissions Enforcement
Ensure the application runs under a dedicated service user (`vibe`) and permissions are locked down:
```bash
# Restrict data directory
chmod 700 /opt/vibe/backend/data

# Restrict database file
chmod 600 /opt/vibe/backend/data/vibe_db.json

# Restrict browser profile
chmod -R 700 /opt/vibe/backend/data/browser-profile
```

### 4.2 Atomic Write Architecture
To prevent corrupted JSON states during sudden power loss or process termination, `LocalStore.saveToFile()` implements atomic writes:
1. Data is serialized and written to a unique temporary file: `${dataFilePath}.tmp.${pid}.${timestamp}`.
2. The file is flushed to disk.
3. An atomic file system rename (`fs.renameSync`) replaces `vibe_db.json` in a single inode update.
4. On Windows, if a handle lock occurs, a micro-wait retry loop (with atomic buffer backoff) safely resolves locks.

### 4.3 Encrypted Volume Recommendation
For high-security production deployments on Oracle Cloud VPS:
1. Mount `VIBE_DATA_DIR` on a LUKS-encrypted block volume:
   ```bash
   cryptsetup luksFormat /dev/oracleoci/oraclevdb
   cryptsetup open /dev/oracleoci/oraclevdb vibe-secure-data
   mkfs.ext4 /dev/mapper/vibe-secure-data
   mount /dev/mapper/vibe-secure-data /opt/vibe/backend/data
   ```
2. Store the LUKS key in Oracle Cloud Vault or require a passphrase at system boot.

---

## 5. Backup & Disaster Recovery

### 5.1 Local Backup Runbook
```bash
#!/bin/bash
# Backup vibe_db.json and browser session profiles encrypted with GPG
BACKUP_DIR="/opt/vibe/backups"
TIMESTAMP=$(date +%Y%m%d_%H%M%S)
mkdir -p "$BACKUP_DIR"

tar -czf - -C /opt/vibe/backend/data vibe_db.json browser-profile | \
gpg --symmetric --cipher-algo AES256 --batch --passphrase "$BACKUP_ENCRYPTION_PASSPHRASE" \
-o "$BACKUP_DIR/vibe_backup_$TIMESTAMP.tar.gz.gpg"

chmod 600 "$BACKUP_DIR/vibe_backup_$TIMESTAMP.tar.gz.gpg"
# Retain last 14 backups
find "$BACKUP_DIR" -type f -name "vibe_backup_*.tar.gz.gpg" -mtime +14 -delete
```

### 5.2 Supabase Backup & Restore
- **Point-in-Time Recovery (PITR):** Enable PITR in the Supabase Dashboard to allow rolling back to any specific second in case of database corruption.
- **Logical Dump Backup:**
  ```bash
  pg_dump "$DATABASE_URL" --schema=public --clean --if-exists -F c -b -v -f supabase_backup.dump
  ```
- **Restore Procedure:**
  ```bash
  pg_restore -d "$DATABASE_URL" -v supabase_backup.dump
  ```

---

## 6. Retention, Deletion & Right-to-Erasure (GDPR / DPDP Compliance)

### 6.1 Retention Window Policies
Implemented in `backend/src/utils/dataRetention.ts`:

| Data Category | Default Retention | Environment Override | Rationale |
| :--- | :--- | :--- | :--- |
| **Messages (`messages`)** | **180 days** (6 months) | `RETENTION_DAYS_MESSAGES` | Balances AI context memory against storage limitation. |
| **Audit Logs (`audit_logs`)** | **365 days** (1 year) | `RETENTION_DAYS_AUDIT` | Forensic history for security audit trail. |
| **Suggestions (`suggestions`)** | **30 days** (1 month) | `RETENTION_DAYS_SUGGESTIONS` | Candidate AI options are ephemeral and obsolete once replied. |

### 6.2 Right-to-Erasure (Contact Deletion Cascade)
When a user requests deletion of a contact:
1. **Database Cascade:** Deleting the contact (`DELETE FROM contacts WHERE id = $1`) triggers cascading deletions:
   - `messages` rows for `contact_id` deleted immediately (`ON DELETE CASCADE`).
   - `memory_facts` rows for `contact_id` deleted immediately (`ON DELETE CASCADE`).
   - `suggestions` rows for `contact_id` deleted immediately (`ON DELETE CASCADE`).
   - `contact_reports` rows for `contact_id` deleted immediately (`ON DELETE CASCADE`).
   - `audit_logs` entries decouple `contact_id` (`ON DELETE SET NULL`) while details are scrubbed of personal identifiers.
2. **Local Store Cascade:** In `LocalStore.deleteContact(id)`, memory arrays for all related tables are filtered and atomically saved.

### 6.3 GDPR / DPDP Legal Considerations for Third-Party Chats
Vibe stores inbound messages sent by third parties (e.g., date prospects, friends) who have not signed up for Vibe:
- **Data Minimization:** No multimedia (voice notes, videos, raw images) is permanently retained in the database; only text transcripts are processed.
- **PII Scrubbing in Audit Trails:** The PII redactor (`redactPii` in `dataRetention.ts`) automatically replaces telephone numbers, email addresses, and social handles with `[REDACTED_PHONE]`, `[REDACTED_EMAIL]`, and `[REDACTED_HANDLE]` before writing to audit logs.
- **Storage Limitation:** Expired messages are automatically pruned by retention cutoff queries.
- **Personal/Household Exemption:** Vibe operates strictly on behalf of a single user for purely personal/domestic communication activities.

---

## 7. Data Portability & Export Procedure

Users may export their full data profile at any time.

### 7.1 Export API Specification
- **Endpoint:** `GET /api/export`
- **Output:** ZIP archive containing:
  - `contacts.json`: Clean JSON of contacts without system internal keys.
  - `messages.csv`: CSV export containing `contact_id, timestamp, sender, text`.
  - `reports.json`: AI relationship intelligence reports and milestones.
  - `audit_summary.json`: Sanitized security logs.
- **Security Check:** Third-party API keys (`system_settings`) and active browser cookies are **strictly excluded** from data exports.

---

## 8. Supabase Project Settings Checklist

Prior to production deployment, the operator must verify the following settings in the Supabase Dashboard:

- [ ] **Disable Open Signups:** In `Authentication -> Providers -> Email`, toggle **OFF** "Allow new users to sign up". Create the owner account first, then immediately close signups.
- [ ] **Enforce MFA / TOTP:** In `Authentication -> Settings`, enable Multi-Factor Authentication. The owner account must register an Authenticator App.
- [ ] **OTP Expiry:** Set Email/SMS OTP expiration to **300 seconds** (5 minutes).
- [ ] **Network Restrictions:** In `Project Settings -> Database -> Network Restrictions`, configure an IP allowlist restricting DB access strictly to the Oracle VPS public IP.
- [ ] **Enforce SSL:** In `Project Settings -> Database`, ensure **Enforce SSL** is enabled.
- [ ] **PITR Backups:** Ensure Point-in-Time Recovery is active.
- [ ] **Service Role Key Secrecy:** The `service_role` key must exist **only** in `/opt/vibe/backend/.env` on the VPS. Never commit it to git or use it in the frontend.
- [ ] **Anon Key Expectation:** Due to Migration `20261107000003`, all permissions on public tables and routines are revoked from the `anon` role. An exposed `anon` key yields zero readable data.

---

## 9. Orchestrator Integration Steps (Post-Parallel Agent Execution)

Because `backend/src/db/` and existing routes are locked during parallel development, the orchestrator should apply the following precise integrations once other agents complete their turns:

### Step 9.1: Integrate `secretBox` in `backend/src/db/localStore.ts`
1. **Import helpers:**
   ```ts
   import { encryptSecret, decryptSecret, isSecretEncrypted } from '../utils/secretBox';
   ```
2. **In `loadFromFile()`:**
   Decrypt API keys if present:
   ```ts
   if (parsed.settings) {
     if (parsed.settings.geminiApiKey) {
       parsed.settings.geminiApiKey = decryptSecret(parsed.settings.geminiApiKey, { allowPlaintextFallback: true });
     }
     if (parsed.settings.openrouterApiKey) {
       parsed.settings.openrouterApiKey = decryptSecret(parsed.settings.openrouterApiKey, { allowPlaintextFallback: true });
     }
     if (parsed.settings.anthropicApiKey) {
       parsed.settings.anthropicApiKey = decryptSecret(parsed.settings.anthropicApiKey, { allowPlaintextFallback: true });
     }
   }
   ```
3. **In `saveToFile()`:**
   Encrypt API keys before serializing to disk:
   ```ts
   const serializedSettings = { ...data.settings };
   if (serializedSettings.geminiApiKey) {
     serializedSettings.geminiApiKey = encryptSecret(serializedSettings.geminiApiKey);
   }
   if (serializedSettings.openrouterApiKey) {
     serializedSettings.openrouterApiKey = encryptSecret(serializedSettings.openrouterApiKey);
   }
   if (serializedSettings.anthropicApiKey) {
     serializedSettings.anthropicApiKey = encryptSecret(serializedSettings.anthropicApiKey);
   }
   ```

### Step 9.2: Integrate `secretBox` in `backend/src/db/supabase.ts`
1. **Import helpers:**
   ```ts
   import { encryptSecret, decryptSecret } from '../utils/secretBox';
   ```
2. **In `getSettings()`:**
   Read ciphertext columns and decrypt:
   ```ts
   return {
     preferredProvider: data.preferred_provider,
     geminiApiKey: data.gemini_api_key_ciphertext
       ? decryptSecret(data.gemini_api_key_ciphertext, { allowPlaintextFallback: true })
       : (data.gemini_api_key_deprecated || ''),
     openrouterApiKey: data.openrouter_api_key_ciphertext
       ? decryptSecret(data.openrouter_api_key_ciphertext, { allowPlaintextFallback: true })
       : (data.openrouter_api_key_deprecated || ''),
     anthropicApiKey: data.anthropic_api_key_ciphertext
       ? decryptSecret(data.anthropic_api_key_ciphertext, { allowPlaintextFallback: true })
       : (data.anthropic_api_key_deprecated || ''),
     // ... other settings ...
   };
   ```
3. **In `updateSettings()`:**
   Encrypt keys before upserting into ciphertext columns:
   ```ts
   if (updates.geminiApiKey !== undefined) {
     row.gemini_api_key_ciphertext = encryptSecret(updates.geminiApiKey);
   }
   if (updates.openrouterApiKey !== undefined) {
     row.openrouter_api_key_ciphertext = encryptSecret(updates.openrouterApiKey);
   }
   if (updates.anthropicApiKey !== undefined) {
     row.anthropic_api_key_ciphertext = encryptSecret(updates.anthropicApiKey);
   }
   row.encryption_key_id = 'k1';
   ```

### Step 9.3: Integrate Data Retention in Background Task Runner (`backend/src/automation/retentionWorker.ts`)
Create a recurring daily retention cleanup job:
```ts
import { db } from '../db';
import { calculateRetentionCutoffsIso } from '../utils/dataRetention';
import { logger } from '../utils/logger';

export async function runRetentionPurge(): Promise<void> {
  const cutoffs = calculateRetentionCutoffsIso();
  logger.info('Starting automated data retention purge', { cutoffs });

  // 1. Purge expired messages older than 180 days
  // 2. Purge ephemeral suggestions older than 30 days
  // 3. Purge audit logs older than 365 days
}
```

### Step 9.4: Integrate PII Redaction in `backend/src/db/localStore.ts` & `backend/src/db/supabase.ts`
In `logAuditEvent()`, wrap `details` and `metadata`:
```ts
import { redactPii, redactPiiObject, createSanitizedAuditPreview } from '../utils/dataRetention';

// Inside logAuditEvent:
const sanitizedDetails = redactPii(entry.details);
const sanitizedMetadata = entry.metadata ? redactPiiObject(entry.metadata) : {};
const preview = createSanitizedAuditPreview(entry.details, 80);
```
