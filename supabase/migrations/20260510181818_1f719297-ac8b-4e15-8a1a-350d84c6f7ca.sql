
INSERT INTO public.app_versions(version, released_at, summary)
VALUES ('0.392', now(), 'Call Intelligence Stufe 3: Telefonie-Pipeline (Twilio) + Live-Coaching-Overlay')
ON CONFLICT (version) DO NOTHING;

INSERT INTO public.changelog_entries(version_id, category, title, description, position)
SELECT v.id, 'feature'::changelog_category, t.title, t.description, t.pos
FROM public.app_versions v
CROSS JOIN (VALUES
  ('Call Intelligence: Live-Coaching aktiv',
   'Edge Functions für Twilio Media Streams, μ-law-Transkription via Whisper und Live-Analyse via GPT-4o-mini. Coaching-Overlay zeigt Emotion, Einwände (rot), Kaufsignale (grün) und Hints (gold) in Echtzeit.',
   0),
  ('Post-Call Report mit Claude',
   'Nach Gesprächsende werden automatisch Zusammenfassung, Einwand-Liste und Lead-Score-Empfehlung via Claude erzeugt und gespeichert.',
   1)
) AS t(title, description, pos)
WHERE v.version = '0.392';
