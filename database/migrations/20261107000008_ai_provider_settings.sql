BEGIN;

-- Provider credentials use the same AES-GCM envelope as the legacy slots.
ALTER TABLE public.system_settings
    ADD COLUMN IF NOT EXISTS mistral_api_key_ciphertext TEXT DEFAULT '',
    ADD COLUMN IF NOT EXISTS mistral_model TEXT DEFAULT '',
    ADD COLUMN IF NOT EXISTS qwen_api_key_ciphertext TEXT DEFAULT '',
    ADD COLUMN IF NOT EXISTS qwen_model TEXT DEFAULT '',
    ADD COLUMN IF NOT EXISTS deepseek_api_key_ciphertext TEXT DEFAULT '',
    ADD COLUMN IF NOT EXISTS deepseek_model TEXT DEFAULT '',
    ADD COLUMN IF NOT EXISTS openai_api_key_ciphertext TEXT DEFAULT '',
    ADD COLUMN IF NOT EXISTS openai_model TEXT DEFAULT '',
    ADD COLUMN IF NOT EXISTS custom_instructions TEXT NOT NULL DEFAULT '',
    ALTER COLUMN gemini_model SET DEFAULT '',
    ALTER COLUMN openrouter_model SET DEFAULT '',
    ALTER COLUMN anthropic_model SET DEFAULT '';

-- The two retired seeded models never need to pin an upgraded installation.
-- Other stored model choices are kept.
UPDATE public.system_settings SET gemini_model = '' WHERE gemini_model = 'gemini-1.5-flash';
UPDATE public.system_settings SET anthropic_model = '' WHERE anthropic_model = 'claude-3-5-haiku-latest';

-- Migration 02 may have left a historic plaintext copy alongside the current
-- credential. Clear that copy only when the credential is encrypted or removed.
CREATE OR REPLACE FUNCTION public.clear_replaced_legacy_provider_keys()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
    provider TEXT;
    legacy_field TEXT;
    ciphertext TEXT;
    new_settings JSONB := pg_catalog.to_jsonb(NEW);
    old_settings JSONB := pg_catalog.to_jsonb(OLD);
BEGIN
    FOREACH provider IN ARRAY ARRAY['gemini', 'openrouter', 'anthropic'] LOOP
        ciphertext := new_settings ->> (provider || '_api_key_ciphertext');
        IF (ciphertext IS NULL AND old_settings ->> (provider || '_api_key_ciphertext') IS NOT NULL)
            OR ciphertext ~ '^v1:[A-Za-z0-9_-]+:[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+$' THEN
            FOREACH legacy_field IN ARRAY ARRAY[provider || '_api_key_deprecated', provider || '_api_key'] LOOP
                IF new_settings ? legacy_field AND new_settings ->> legacy_field <> '' THEN
                    NEW := pg_catalog.jsonb_populate_record(NEW, pg_catalog.jsonb_build_object(legacy_field, ''));
                END IF;
            END LOOP;
        END IF;
    END LOOP;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS clear_replaced_legacy_provider_keys ON public.system_settings;
CREATE TRIGGER clear_replaced_legacy_provider_keys
BEFORE UPDATE OF gemini_api_key_ciphertext, openrouter_api_key_ciphertext, anthropic_api_key_ciphertext
ON public.system_settings
FOR EACH ROW EXECUTE FUNCTION public.clear_replaced_legacy_provider_keys();

-- Apply the same cleanup to rows already holding an encrypted envelope.
UPDATE public.system_settings
SET gemini_api_key_ciphertext = gemini_api_key_ciphertext
WHERE gemini_api_key_ciphertext LIKE 'v1:%'
    OR openrouter_api_key_ciphertext LIKE 'v1:%'
    OR anthropic_api_key_ciphertext LIKE 'v1:%';

COMMIT;
