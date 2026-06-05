WITH v AS (
  INSERT INTO public.app_versions (version, released_at, summary)
  VALUES ('0.509', now(), 'Geführte Demo-Tour & neue Rolle Demo-User')
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description, position)
SELECT v.id, c.category::changelog_category, c.title, c.description, c.position
FROM v, (VALUES
  ('feature', 'Neue Rolle: Demo-User', 'Pro Organisation ist jetzt eine Rolle "Demo-User" verfügbar — gedacht für Vorführ- und Test-Accounts. Lese-Rechte auf Dashboard, Leads, Notizen und Audit-Log; keine Schreib- oder Telefonie-Rechte.', 0),
  ('feature', 'Geführte Demo-Tour mit 16 Stationen', 'Demo-User bekommen beim ersten Login automatisch eine geführte Tour durch den kompletten CRM-Flow: Marketing → Lead-Eingang → Pipeline → Telefonie → Call Intelligence → Coaching → Compliance → Tarif. Mit Praxisbeispielen pro Station und Direkt-Links in jede Funktion.', 1),
  ('improvement', 'Demo-Tour erneut startbar', 'Im Profil-Header gibt es für Demo-User einen eigenen "Demo-Tour starten"-Button, sodass die Tour jederzeit wiederholt werden kann.', 2)
) AS c(category, title, description, position);