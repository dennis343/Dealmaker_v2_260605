WITH v AS (
  INSERT INTO public.app_versions (version, released_at, summary)
  VALUES ('0.681', now(), 'Hilfe, Handbuch, FAQ und Onboarding-Touren mit harmonisierter Begriffs- und Navigationssprache.')
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description, position)
SELECT v.id, c.category::changelog_category, c.title, c.description, c.position
FROM v, (VALUES
  ('improvement','Einheitliche Begriffe in Hilfe & Touren','„Outreach" überall durch „Power Dialer" ersetzt, „Call Intelligence" durch „Call-Coach". Texte sprechen jetzt konsequent von den Bereichen ARBEITEN, MODULE und AUSWERTUNG.',1),
  ('improvement','Handbuch nach Seitenleisten-Bereichen sortiert','Funktions-Übersicht ist jetzt in ARBEITEN, MODULE, AUSWERTUNG, Administration und Mein Profil gruppiert – identisch zur Navigation. Sparring und Zahlungs-Forecast ergänzt.',2),
  ('improvement','Produkt- und Demo-Tour aktualisiert','Touren benennen jetzt Module korrekt (Power Dialer, Call-Coach, Sparring, Automationen, Marketing-Analytics) und verweisen auf die richtigen Seitenleisten-Bereiche statt auf alte Sammel-Begriffe.',3)
) AS c(category,title,description,position);