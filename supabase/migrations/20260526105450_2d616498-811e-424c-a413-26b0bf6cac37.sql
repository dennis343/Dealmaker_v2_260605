-- Telephony provider capabilities: distinguish full (live audio) vs post-call-only providers
ALTER TABLE public.telephony_integrations
  ADD COLUMN IF NOT EXISTS provider_mode text NOT NULL DEFAULT 'full',
  ADD COLUMN IF NOT EXISTS capabilities jsonb NOT NULL DEFAULT '{
    "live_audio": false,
    "call_recording": false,
    "call_metadata": false,
    "sms": false
  }'::jsonb;

CREATE TABLE IF NOT EXISTS public.telephony_provider_caps (
  provider text PRIMARY KEY,
  label text NOT NULL,
  live_audio boolean NOT NULL DEFAULT false,
  call_recording boolean NOT NULL DEFAULT false,
  call_metadata boolean NOT NULL DEFAULT false,
  sms boolean NOT NULL DEFAULT false,
  setup_notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.telephony_provider_caps ENABLE ROW LEVEL SECURITY;

-- Public read-only lookup table (no PII; describes provider features)
DROP POLICY IF EXISTS tpc_select ON public.telephony_provider_caps;
CREATE POLICY tpc_select ON public.telephony_provider_caps FOR SELECT
  TO authenticated USING (true);

INSERT INTO public.telephony_provider_caps (provider, label, live_audio, call_recording, call_metadata, sms, setup_notes) VALUES
  ('twilio',   'Twilio',   true,  true,  true,  true,  'Empfohlen. Media Streams für Live-Audio. Nummern über twilio.com.'),
  ('telnyx',   'Telnyx',   true,  true,  true,  true,  'Twilio-Alternative. SIP-Trunking für Rufnummernportierung.'),
  ('placetel', 'Placetel', false, true,  true,  false, 'Nur Post-Call-Analyse. Placetel API liefert keinen Live-Audio-Stream.'),
  ('sipgate',  'Sipgate',  false, true,  true,  false, 'Nur Post-Call-Analyse. Keine Live-Audio-API verfügbar.'),
  ('generic',  'Anderer',  false, false, false, false, 'Manueller Betrieb. Keine automatische Integration.')
ON CONFLICT (provider) DO UPDATE SET
  label = EXCLUDED.label,
  live_audio = EXCLUDED.live_audio,
  call_recording = EXCLUDED.call_recording,
  call_metadata = EXCLUDED.call_metadata,
  sms = EXCLUDED.sms,
  setup_notes = EXCLUDED.setup_notes;

-- Trigger: keep capabilities + provider_mode in sync with provider via caps table
CREATE OR REPLACE FUNCTION public.sync_telephony_capabilities()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _caps public.telephony_provider_caps%ROWTYPE;
BEGIN
  SELECT * INTO _caps FROM public.telephony_provider_caps WHERE provider = NEW.provider;
  IF FOUND THEN
    NEW.capabilities := jsonb_build_object(
      'live_audio', _caps.live_audio,
      'call_recording', _caps.call_recording,
      'call_metadata', _caps.call_metadata,
      'sms', _caps.sms
    );
    NEW.provider_mode := CASE WHEN _caps.live_audio THEN 'full' ELSE 'post_only' END;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_ti_sync_caps ON public.telephony_integrations;
CREATE TRIGGER trg_ti_sync_caps
  BEFORE INSERT OR UPDATE OF provider ON public.telephony_integrations
  FOR EACH ROW EXECUTE FUNCTION public.sync_telephony_capabilities();

-- Backfill existing rows
UPDATE public.telephony_integrations ti
SET capabilities = jsonb_build_object(
      'live_audio', c.live_audio,
      'call_recording', c.call_recording,
      'call_metadata', c.call_metadata,
      'sms', c.sms
    ),
    provider_mode = CASE WHEN c.live_audio THEN 'full' ELSE 'post_only' END
FROM public.telephony_provider_caps c
WHERE ti.provider = c.provider;