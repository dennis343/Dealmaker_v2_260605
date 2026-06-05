CREATE OR REPLACE FUNCTION public.rate_playbook_entry(_entry_id uuid, _helpful boolean)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  UPDATE public.playbook_entries
     SET usage_count = usage_count + 1,
         helpful_count = helpful_count + CASE WHEN _helpful THEN 1 ELSE 0 END,
         unhelpful_count = unhelpful_count + CASE WHEN _helpful THEN 0 ELSE 1 END
   WHERE id = _entry_id
     AND organization_id = public.current_org_id();
$$;

REVOKE EXECUTE ON FUNCTION public.rate_playbook_entry(uuid, boolean) FROM anon;
GRANT EXECUTE ON FUNCTION public.rate_playbook_entry(uuid, boolean) TO authenticated;

WITH v AS (
  INSERT INTO public.app_versions (version, released_at, summary)
  VALUES ('0.457', now(), 'Playbook: sofort-Matching am Endgerät + Reporting')
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description)
SELECT id, 'feature'::changelog_category, 'Sales-Playbook reagiert in Echtzeit',
       'Live-Antworten erscheinen jetzt innerhalb von Sekundenbruchteilen direkt am Endgerät — die KI-Auswertung im 15-Sekunden-Takt verfeinert die Antwort zusätzlich. Neuer Reporting-Tab zeigt, welche Antworten in echten Gesprächen am häufigsten als hilfreich bzw. unpassend bewertet werden — pro Einwand-Typ und mit Trefferquote.'
FROM v;