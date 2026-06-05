-- Live Coach: Consent flow extensions
ALTER TABLE public.call_consents
  ADD COLUMN IF NOT EXISTS call_session_id   uuid REFERENCES public.call_sessions(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS consent_method    text,
  ADD COLUMN IF NOT EXISTS call_type         text,
  ADD COLUMN IF NOT EXISTS announcement_text text,
  ADD COLUMN IF NOT EXISTS confirmed_at      timestamptz,
  ADD COLUMN IF NOT EXISTS confirmed_by      uuid REFERENCES auth.users(id);

CREATE INDEX IF NOT EXISTS idx_call_consents_session ON public.call_consents(call_session_id);

-- Allow service-role inserts (audio_announcement) without granted_by_user_id requirement:
-- granted_by_user_id stays NOT NULL for backwards-compat. Audio inserts will use the
-- session's user_id as granted_by_user_id (set in the edge function logic).

-- telephony_integrations: consent announcement config
ALTER TABLE public.telephony_integrations
  ADD COLUMN IF NOT EXISTS consent_announcement_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS consent_announcement_text    text DEFAULT
    'Dieses Gespräch wird zu Coaching-Zwecken KI-analysiert. Die Analyse ist nur für den Berater sichtbar. Falls Sie nicht einverstanden sind, teilen Sie dies bitte jetzt mit.',
  ADD COLUMN IF NOT EXISTS consent_announcement_voice   text NOT NULL DEFAULT 'alice',
  ADD COLUMN IF NOT EXISTS consent_announcement_lang    text NOT NULL DEFAULT 'de-DE',
  ADD COLUMN IF NOT EXISTS consent_announcement_pause_sec integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS consent_skip_if_returning    boolean NOT NULL DEFAULT false;