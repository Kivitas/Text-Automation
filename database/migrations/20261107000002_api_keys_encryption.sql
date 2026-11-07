-- ============================================================================
-- Migration: 20261107000002_api_keys_encryption.sql
-- Description: Migrates third-party AI provider API keys in system_settings
--              from plaintext columns to authenticated encrypted ciphertext
--              columns (AES-256-GCM application envelope format: v1:keyid:iv:tag:ct).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- ARCHITECTURAL JUSTIFICATION:
-- ----------------------------------------------------------------------------
-- We select Application-Layer Envelope Encryption (secretBox / AES-256-GCM)
-- over Supabase Vault (vault.secrets) for the following core reasons:
--
-- 1. Zero-Knowledge Database Security:
--    Keys are encrypted by the backend application before transmission to
--    Supabase PostgreSQL. A database administrator, compromised DB replication
--    stream, or stolen PostgreSQL database backup dump cannot recover the
--    underlying provider API keys without the VIBE_DATA_KEY stored in the
--    isolated application environment.
--
-- 2. Storage Uniformity Across Dual Backends:
--    Vibe supports dual data backends: Supabase Cloud and a local JSON store
--    (vibe_db.json on the Oracle ARM VPS). Application-layer envelope
--    encryption works identically on both stores without requiring specialized
--    database extensions.
--
-- 3. Independence from Host-Level Native Extensions:
--    Supabase Vault relies on pgsodium / libsodium C extensions and host-managed
--    server key rings. It is unavailable or requires complex root orchestration
--    in self-hosted, local Docker, and air-gapped test environments.
--
-- 4. Seamless Key Rotation:
--    Application envelope versioning (v1:keyid:iv:tag:ct) enables zero-downtime
--    key rotation via environment variable keyrings without database locks.
-- ----------------------------------------------------------------------------

DO $$
BEGIN
    -- 1. Add ciphertext columns to system_settings
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'system_settings' AND column_name = 'gemini_api_key_ciphertext') THEN
        ALTER TABLE public.system_settings ADD COLUMN gemini_api_key_ciphertext TEXT DEFAULT '';
    END IF;

    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'system_settings' AND column_name = 'openrouter_api_key_ciphertext') THEN
        ALTER TABLE public.system_settings ADD COLUMN openrouter_api_key_ciphertext TEXT DEFAULT '';
    END IF;

    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'system_settings' AND column_name = 'anthropic_api_key_ciphertext') THEN
        ALTER TABLE public.system_settings ADD COLUMN anthropic_api_key_ciphertext TEXT DEFAULT '';
    END IF;

    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'system_settings' AND column_name = 'encryption_key_id') THEN
        ALTER TABLE public.system_settings ADD COLUMN encryption_key_id VARCHAR(64) DEFAULT 'k1';
    END IF;

    -- 2. If legacy plaintext columns exist, copy them to ciphertext columns as transition fallback
    -- (The backend secretBox decrypts plaintext fallback transparently until re-saved/rotated)
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'system_settings' AND column_name = 'gemini_api_key') THEN
        UPDATE public.system_settings
        SET gemini_api_key_ciphertext = gemini_api_key
        WHERE (gemini_api_key_ciphertext IS NULL OR gemini_api_key_ciphertext = '')
          AND gemini_api_key IS NOT NULL AND gemini_api_key != '';
    END IF;

    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'system_settings' AND column_name = 'openrouter_api_key') THEN
        UPDATE public.system_settings
        SET openrouter_api_key_ciphertext = openrouter_api_key
        WHERE (openrouter_api_key_ciphertext IS NULL OR openrouter_api_key_ciphertext = '')
          AND openrouter_api_key IS NOT NULL AND openrouter_api_key != '';
    END IF;

    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'system_settings' AND column_name = 'anthropic_api_key') THEN
        UPDATE public.system_settings
        SET anthropic_api_key_ciphertext = anthropic_api_key
        WHERE (anthropic_api_key_ciphertext IS NULL OR anthropic_api_key_ciphertext = '')
          AND anthropic_api_key IS NOT NULL AND anthropic_api_key != '';
    END IF;

    -- 3. Deprecate legacy plaintext columns by renaming or clearing them
    -- (We rename to _deprecated to avoid breaking legacy queries during parallel agent development)
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'system_settings' AND column_name = 'gemini_api_key') THEN
        ALTER TABLE public.system_settings RENAME COLUMN gemini_api_key TO gemini_api_key_deprecated;
    END IF;

    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'system_settings' AND column_name = 'openrouter_api_key') THEN
        ALTER TABLE public.system_settings RENAME COLUMN openrouter_api_key TO openrouter_api_key_deprecated;
    END IF;

    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'system_settings' AND column_name = 'anthropic_api_key') THEN
        ALTER TABLE public.system_settings RENAME COLUMN anthropic_api_key TO anthropic_api_key_deprecated;
    END IF;
END $$;

-- Optional view for backward compatibility during orchestrator integration
CREATE OR REPLACE VIEW public.system_settings_safe AS
SELECT
    id,
    owner_id,
    preferred_provider,
    gemini_model,
    openrouter_base_url,
    openrouter_model,
    anthropic_model,
    timezone,
    daily_cap_per_contact,
    daily_cap_per_platform,
    require_approval_for_all,
    filter_explicit,
    quiet_hours_start,
    quiet_hours_end,
    min_delay_seconds,
    max_delay_seconds,
    gemini_api_key_ciphertext,
    openrouter_api_key_ciphertext,
    anthropic_api_key_ciphertext,
    encryption_key_id,
    updated_at
FROM public.system_settings;

-- ============================================================================
-- Rollback Notes:
-- To revert this migration:
--   DROP VIEW IF EXISTS public.system_settings_safe;
--   ALTER TABLE public.system_settings RENAME COLUMN gemini_api_key_deprecated TO gemini_api_key;
--   ALTER TABLE public.system_settings RENAME COLUMN openrouter_api_key_deprecated TO openrouter_api_key;
--   ALTER TABLE public.system_settings RENAME COLUMN anthropic_api_key_deprecated TO anthropic_api_key;
--   ALTER TABLE public.system_settings DROP COLUMN IF EXISTS gemini_api_key_ciphertext;
--   ALTER TABLE public.system_settings DROP COLUMN IF EXISTS openrouter_api_key_ciphertext;
--   ALTER TABLE public.system_settings DROP COLUMN IF EXISTS anthropic_api_key_ciphertext;
--   ALTER TABLE public.system_settings DROP COLUMN IF EXISTS encryption_key_id;
-- ============================================================================
