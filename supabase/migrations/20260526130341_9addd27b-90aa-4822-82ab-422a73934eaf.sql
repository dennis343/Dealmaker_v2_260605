WITH v AS (
  INSERT INTO public.app_versions (version, summary, headline, intro)
  VALUES (
    '0.669',
    'Voice-Sparring: KI wird nicht mehr durch eigene Lautsprecher-Stimme unterbrochen.',
    'Sparring: Sauberer KI-Redefluss',
    'Echo-Cancellation und unempfindlicheres Server-VAD verhindern, dass die KI mitten im Satz abbricht.'
  )
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description, benefit, position)
SELECT v.id, c.category::changelog_category, c.title, c.description, c.benefit, c.position FROM v,
(VALUES
  ('fix','KI-Sparring bricht nicht mehr mitten im Satz ab','Mikrofon erzwingt jetzt Echo-Cancellation, Noise-Suppression und Auto-Gain. Server-VAD-Schwelle auf 0.75 angehoben, geforderte Stille auf 800ms verlaengert.','Die KI spricht ihre Antworten vollstaendig zu Ende, auch wenn ueber Lautsprecher statt Kopfhoerer gehoert wird.',1),
  ('improvement','Tipp zu Kopfhoerern beim Sparring-Start','Beim Start eines Voice-Sparrings wird der Hinweis eingeblendet, ein Headset zu nutzen.','Anwender vermeiden die haeufigste Ursache fuer Audio-Abbrueche bereits vor dem Verbindungsaufbau.',2)
) AS c(category, title, description, benefit, position);

UPDATE public.feedback_items
SET status = 'resolved'
WHERE id IN (
  'c9f7d380-ed96-49c2-a2aa-5ab6b74b916a',
  'a7474275-d537-40ee-90f0-5cb2f05f3bbd'
)
AND status <> 'resolved';