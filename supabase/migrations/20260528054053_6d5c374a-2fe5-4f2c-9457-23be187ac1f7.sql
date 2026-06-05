WITH v AS (
  INSERT INTO public.app_versions (version, released_at, summary)
  VALUES ('0.682', now(), 'Vollständige Mobile-Optimierung – speziell für moderne iPhones mit Notch und Home-Indicator.')
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description, position)
SELECT v.id, c.category::changelog_category, c.title, c.description, c.position
FROM v, (VALUES
  ('improvement','Safe-Area für iPhone-Notch und Home-Indicator','Header, Sidebar, Dialoge und Sheets respektieren jetzt die Sicherheitszonen moderner iPhones (viewport-fit=cover). Nichts wird mehr vom Notch oder der Home-Leiste verdeckt.',1),
  ('improvement','Dialoge als Bottom-Sheet auf dem Handy','Modal-Dialoge öffnen sich auf mobilen Geräten als angenehm bedienbares Bottom-Sheet mit Drag-Indikator, scrollen sauber und enden über dem Home-Indicator. Auf Desktop bleibt das klassische zentrierte Modal.',2),
  ('improvement','Keine ungewollten iOS-Zooms mehr','Formularfelder erzwingen auf Mobilgeräten 16px Schriftgröße – Safari zoomt beim Tippen nicht mehr in das Feld hinein.',3),
  ('improvement','Größere Touch-Ziele','Buttons und Sidebar-Trigger haben auf Touch-Geräten mindestens 40–44px Höhe für sichere Bedienung mit dem Daumen.',4),
  ('improvement','Sticky Header mit Backdrop-Blur','Der obere Balken bleibt beim Scrollen sichtbar, mit weichem Blur-Effekt – moderner iOS-Stil.',5),
  ('improvement','Saubere mobile Höhen (dvh)','Anmelde- und App-Layouts nutzen dynamische Viewport-Höhe – kein Spring mehr, wenn die Adressleiste in Safari ein- oder ausblendet.',6)
) AS c(category,title,description,position);