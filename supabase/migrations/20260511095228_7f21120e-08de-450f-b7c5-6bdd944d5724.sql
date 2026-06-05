ALTER TABLE public.app_versions
  ADD COLUMN IF NOT EXISTS headline text,
  ADD COLUMN IF NOT EXISTS intro text;

ALTER TABLE public.changelog_entries
  ADD COLUMN IF NOT EXISTS link text,
  ADD COLUMN IF NOT EXISTS cta_label text,
  ADD COLUMN IF NOT EXISTS benefit text;

UPDATE public.app_versions SET
  headline = 'Anrufe landen ab sofort automatisch in der Historie',
  intro = 'Du musst nichts mehr von Hand protokollieren. Sobald Du auf „Anrufen" klickst, sehen alle im Team den Anruf, Dauer und – wenn aktiviert – die KI-Auswertung.'
WHERE version = '0.437';

UPDATE public.changelog_entries SET
  benefit = 'Kein Anruf geht mehr verloren – auch wenn Du das Protokoll nicht von Hand öffnest.',
  description = 'Klick auf „Anrufen" reicht: Der Anruf erscheint sofort in der Kontakthistorie des Leads. Nach dem Gespräch ergänzt die Live-Call-Intelligence automatisch Dauer, Stimmung und Zusammenfassung.',
  link = '/leads',
  cta_label = 'Zur Lead-Übersicht'
WHERE version_id = (SELECT id FROM public.app_versions WHERE version = '0.437') AND title ILIKE 'Automatisches Protokoll%';

UPDATE public.app_versions SET
  headline = 'Webhook-Token kopieren – jetzt auch in Safari',
  intro = 'Wenn Du den Marketing-Webhook in Tools wie Make oder Zapier einrichtest, kannst Du Token und URL jetzt aus jedem Browser per Klick kopieren.'
WHERE version = '0.436';

UPDATE public.changelog_entries SET
  benefit = 'Ein Klick auf „Kopieren" reicht – egal ob Chrome, Safari oder Firefox.',
  description = 'Falls das Kopieren früher in Safari nichts gemacht hat: behoben. Im Token-Feld kannst Du jetzt zusätzlich antippen, um alles auf einmal zu markieren.',
  link = '/admin/marketing-integrations',
  cta_label = 'Marketing-Integrationen öffnen'
WHERE version_id = (SELECT id FROM public.app_versions WHERE version = '0.436');

UPDATE public.app_versions SET
  headline = 'Leads anlegen ohne die Maus zu benutzen',
  intro = 'Speziell für Kolleginnen und Kollegen, die mit der Tastatur schneller sind: Du kannst neue Leads jetzt komplett mit Tab und Enter erfassen.'
WHERE version = '0.435';

UPDATE public.changelog_entries SET
  benefit = 'Schneller anlegen, weniger Maus-Wege – ideal beim Telefonieren.',
  description = 'Beim „Neuer Lead"-Dialog springt der Cursor automatisch ins erste Feld. Mit Tab gehst Du durchs Formular, mit Enter speicherst Du. Auch die Browser-Autovervollständigung für Name, E-Mail und Telefon wird unterstützt.',
  link = '/leads',
  cta_label = 'Lead anlegen'
WHERE version_id = (SELECT id FROM public.app_versions WHERE version = '0.435');

UPDATE public.app_versions SET
  headline = 'Marketing-Webhook: Token-Generierung repariert',
  intro = 'Wer ein neues Marketing-Token braucht, bekommt es jetzt zuverlässig angezeigt – einmalig, wie es sein soll.'
WHERE version = '0.434';

UPDATE public.changelog_entries SET
  benefit = 'Du bekommst beim Rotieren wieder verlässlich ein neues Token zurück.',
  description = 'Beim Token-Rotieren wurde manchmal kein Wert angezeigt. Das ist behoben. Bitte direkt nach dem Erzeugen kopieren – das Token wird aus Sicherheitsgründen nur einmal eingeblendet.',
  link = '/admin/marketing-integrations',
  cta_label = 'Token jetzt rotieren'
WHERE version_id = (SELECT id FROM public.app_versions WHERE version = '0.434');

UPDATE public.app_versions SET
  headline = 'Mehrere Leads in der Pipeline gleichzeitig bewegen',
  intro = 'Du kannst in der Pipeline jetzt mehrere Karten auf einmal auswählen und für alle dieselbe Phasen-Automation ausführen.'
WHERE version = '0.433';

UPDATE public.changelog_entries SET
  benefit = 'Spare Zeit bei Routinen wie „Erinnerung an alle B-Leads schicken".',
  description = 'Markiere mehrere Leads in einer Spalte, wähle eine passende Automation und siehe sofort, wie viele ausgeführt, übersprungen oder verschoben wurden.',
  link = '/pipeline',
  cta_label = 'Zur Pipeline'
WHERE version_id = (SELECT id FROM public.app_versions WHERE version = '0.433');

INSERT INTO public.app_versions (version, summary, headline, intro, released_at)
VALUES (
  '0.438',
  'Changelog & Versionshinweise jetzt verständlich für alle.',
  'Verständliche Versionshinweise',
  'Hier siehst Du jetzt auf einen Blick, was neu ist, was Dir das bringt und wo Du es ausprobieren kannst – ohne technisches Kauderwelsch.',
  now()
)
ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary, headline = EXCLUDED.headline, intro = EXCLUDED.intro;

INSERT INTO public.changelog_entries (version_id, category, title, description, benefit, link, cta_label, position)
SELECT v.id, 'improvement', 'Was ist neu? – jetzt in Klartext',
  'Jede Änderung zeigt nun einen kurzen Nutzen-Satz („Was bringt mir das?") und einen Button, der Dich direkt an die richtige Stelle in der App führt.',
  'Du verstehst sofort, wozu eine Neuerung gut ist und wo Du sie findest.',
  '/profile?tab=changelog', 'Versionshinweise ansehen', 0
FROM public.app_versions v WHERE v.version = '0.438'
ON CONFLICT DO NOTHING;