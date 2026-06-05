-- Allow admins to delete snapshots (retention / DSGVO erasure)
DROP POLICY IF EXISTS "lcis delete admin" ON public.live_call_intelligence_snapshots;
CREATE POLICY "lcis delete admin"
  ON public.live_call_intelligence_snapshots
  FOR DELETE
  TO authenticated
  USING (
    public.is_org_member(organization_id)
    AND public.has_permission('manage_system_settings', organization_id)
  );

-- Indexes for the audit page and per-session queries
CREATE INDEX IF NOT EXISTS idx_lcis_org_created
  ON public.live_call_intelligence_snapshots (organization_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_lcis_session
  ON public.live_call_intelligence_snapshots (session_key, ts_seconds);
CREATE INDEX IF NOT EXISTS idx_lcis_case
  ON public.live_call_intelligence_snapshots (case_id)
  WHERE case_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_lcis_recording
  ON public.live_call_intelligence_snapshots (recording_id)
  WHERE recording_id IS NOT NULL;