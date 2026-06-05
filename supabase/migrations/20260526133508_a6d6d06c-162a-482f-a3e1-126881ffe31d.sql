UPDATE public.feedback_items
SET status = 'awaiting_user_check',
    admin_response = COALESCE(admin_response, '') ||
      E'\n\nv0.671 Re-Check: Screenshot-Auswahl wurde komplett auf SelectionCaptureV2 umgestellt (Windows-tauglich, klare visuelle Markierung beim Aufziehen). Bitte erneut testen.'
WHERE id = '3389615e-0238-445f-aeed-99bd7bb291d9';

UPDATE public.feedback_items
SET status = 'awaiting_user_check'
WHERE id IN (
  'ef9833b9-56d3-40ed-878c-6099963156e3',
  '5140f713-834b-4449-a939-e0d90eaadbdc'
);

UPDATE public.feedback_items
SET status = 'awaiting_user_check',
    admin_response = 'v0.671: Hangup-Fallback verbessert. hangupTelephonyCall findet jetzt offene Calls auch ohne user_id (Inbound-Webhooks, Calls von Kollegen) und als letzten Fallback den jüngsten offenen Call der Org. Wenn der Provider keinen API-Hangup unterstützt, schließt das UI sauber und zeigt den Hinweis, am Endgerät aufzulegen. Bitte erneut testen.'
WHERE id = 'c6fce5fe-6d97-4757-bba6-c243d3c9101b';

INSERT INTO public.app_versions(version, released_at, summary, headline)
VALUES ('0.671', now(), 'Bugreporter-Triage und robusterer Auflegen-Button.', 'Bugfixing & Telefonie')
ON CONFLICT (version) DO NOTHING;

INSERT INTO public.changelog_entries(version_id, category, title, description, position)
SELECT v.id, 'fix'::changelog_category, 'Auflegen-Button robuster',
       'hangupTelephonyCall findet offene Calls jetzt auch ohne user_id und als Fallback den jüngsten offenen Org-Call.', 0
FROM public.app_versions v WHERE v.version='0.671';

INSERT INTO public.changelog_entries(version_id, category, title, description, position)
SELECT v.id, 'improvement'::changelog_category, 'Bugreporter-Triage',
       'Vier „Überarbeitung nötig"-Tickets erneut geprüft und auf „Wartet auf Nutzer-Check" gesetzt.', 1
FROM public.app_versions v WHERE v.version='0.671';