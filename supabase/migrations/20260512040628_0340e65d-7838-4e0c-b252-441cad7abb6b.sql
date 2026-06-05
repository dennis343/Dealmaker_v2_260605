CREATE TABLE IF NOT EXISTS public.call_block_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reason text NOT NULL,
  central_enabled boolean,
  central_api_active boolean,
  central_label text,
  central_number text,
  page_path text,
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_call_block_events_org_created
  ON public.call_block_events (organization_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_call_block_events_user_created
  ON public.call_block_events (user_id, created_at DESC);

ALTER TABLE public.call_block_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cbe_insert_self ON public.call_block_events;
CREATE POLICY cbe_insert_self ON public.call_block_events
FOR INSERT TO authenticated
WITH CHECK (
  user_id = auth.uid()
  AND public.is_org_member(organization_id)
);

DROP POLICY IF EXISTS cbe_select_self_or_admin ON public.call_block_events;
CREATE POLICY cbe_select_self_or_admin ON public.call_block_events
FOR SELECT TO authenticated
USING (
  user_id = auth.uid()
  OR public.has_permission('view_audit_logs', organization_id)
);

-- Changelog v0.480
DO $$
DECLARE v_id uuid;
BEGIN
  INSERT INTO public.app_versions (version, released_at, summary)
  VALUES ('0.480', now(), 'Audit für blockierte Anrufe + Performance-Monitor + erweiterte Hilfe')
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id INTO v_id;

  INSERT INTO public.changelog_entries (version_id, category, title, description) VALUES
    (v_id, 'security', 'Audit für blockierte Anrufe',
     'Jeder Anruf, der wegen fehlender oder inaktiver Telefonie-API nicht startet, wird serverseitig protokolliert und ist für Admins mit Audit-Recht einsehbar.'),
    (v_id, 'improvement', 'Performance-Monitor für Admin-Bereich',
     'Render-Zeiten des Admin-Layouts und der Analytics-Seite sowie die Anzahl der Label-Berechnungen pro Seite werden gemessen und als Kennzahlen im Admin angezeigt.'),
    (v_id, 'improvement', 'FAQ um neue Telefonie-Hinweise erweitert',
     'Neue Antworten beschreiben die drei Zustände des Zentral-Toggles (aktiv, in Vorbereitung, inaktiv) und nennen den genauen Pfad zur Aktivierung in der Administration.');
END $$;