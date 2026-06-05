ALTER TABLE public.fonio_agent_configs
  ADD COLUMN IF NOT EXISTS voicemail_audio_url text,
  ADD COLUMN IF NOT EXISTS voicemail_message text;