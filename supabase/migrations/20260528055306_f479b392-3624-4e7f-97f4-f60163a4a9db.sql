WITH v AS (
  INSERT INTO public.app_versions (version, released_at, summary)
  VALUES ('0.684', now(), 'Veraltete Bezeichnungen Outreach und Call Intelligence projektweit ersetzt – Terminologie-Audit ohne Fehler oder Warnungen.')
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description, position)
SELECT v.id, c.category::changelog_category, c.title, c.description, c.position
FROM v, (VALUES
  ('improvement','Call Intelligence heisst jetzt durchgaengig Call-Coach','Saemtliche Ueberschriften, Add-on-Karten, Hilfetexte, Tour-Inhalte, Abrechnungs-Labels und Admin-Bereiche verwenden jetzt einheitlich Call-Coach statt Call Intelligence. Auch Live-Anzeigen, Tarifseite und Lead-Call-Reports wurden aktualisiert.',1),
  ('improvement','Outreach durch passende Modul-Namen ersetzt','Wo bisher Outreach stand, steht jetzt der treffende Begriff: Power Dialer (Listen abtelefonieren), Kampagnen (Reporting und No-Show-Reaktivierung) oder schlicht ausgehender Anruf (Fehlermeldungen). Login-Seite, Admin-Uebersicht, Konfigurationsseiten und Toasts wurden komplett angeglichen.',2),
  ('improvement','Terminologie-Audit jetzt CI-grün','Der automatische Terminologie-Audit findet keine veralteten Begriffe mehr in user-sichtbarem Text. CI-Skript audit:terminology:ci laeuft sauber durch.',3)
) AS c(category,title,description,position)
ON CONFLICT DO NOTHING;
