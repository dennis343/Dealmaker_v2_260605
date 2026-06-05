
WITH v AS (
  INSERT INTO public.app_versions (version, released_at, summary)
  VALUES ('0.656', now(), 'Screenshot-Tool: Sidebar bleibt sichtbar, kein Pixelsprung, Markierung sichtbar (Windows-Fix)')
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description, position)
SELECT v.id, 'fix'::changelog_category, 'Screenshot-Funktion auf Windows repariert',
       'Seitenleiste bleibt im Screenshot sichtbar (nur der Feedback-Button wird ausgeblendet), keine Pixelverschiebung mehr beim Capture, und der markierte Bereich wird zuverlässig im Cropper angezeigt.', 0
FROM v;

UPDATE public.feedback_items
SET status = 'awaiting_user_check',
    admin_response = 'v0.656: Drei Ursachen behoben — (A) Sidebar wird nicht mehr versteckt, weil wir jetzt nur noch den Feedback-Button (data-screenshot-hide) ausblenden statt aller fixed/sticky-Elemente. (B) Kein erzwungenes scale/width/height mehr beim Capture → kein Layout-Reflow auf Windows. (C) SVG-Overlay nutzt jetzt 100%-Geometrie statt clientWidth/Height, sodass die Markierung auf allen Browsern dargestellt wird. Bitte erneut testen.',
    updated_at = now()
WHERE title ILIKE '%Screenshot%' AND title ILIKE '%Windows%';
