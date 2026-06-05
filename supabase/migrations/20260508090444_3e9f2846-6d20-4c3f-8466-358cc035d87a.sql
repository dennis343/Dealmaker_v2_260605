CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END;
$$;

CREATE TABLE IF NOT EXISTS public.feedback_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id UUID NOT NULL,
  organization_id UUID,
  type TEXT NOT NULL CHECK (type IN ('bug','feature_request','other')),
  severity TEXT NOT NULL DEFAULT 'medium' CHECK (severity IN ('low','medium','high','critical')),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','in_progress','awaiting_user_check','needs_rework','resolved','duplicate','closed','wont_fix')),
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  page_url TEXT,
  user_agent TEXT,
  recent_errors JSONB,
  admin_response TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_feedback_items_reporter ON public.feedback_items(reporter_id);
CREATE INDEX IF NOT EXISTS idx_feedback_items_status ON public.feedback_items(status);
CREATE INDEX IF NOT EXISTS idx_feedback_items_created ON public.feedback_items(created_at DESC);

CREATE TABLE IF NOT EXISTS public.feedback_attachments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  feedback_id UUID NOT NULL REFERENCES public.feedback_items(id) ON DELETE CASCADE,
  uploader_id UUID NOT NULL,
  storage_path TEXT NOT NULL,
  original_filename TEXT,
  mime_type TEXT,
  size_bytes BIGINT,
  is_screenshot BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_feedback_attachments_feedback ON public.feedback_attachments(feedback_id);

DROP TRIGGER IF EXISTS feedback_items_set_updated_at ON public.feedback_items;
CREATE TRIGGER feedback_items_set_updated_at
BEFORE UPDATE ON public.feedback_items
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

ALTER TABLE public.feedback_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.feedback_attachments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS fi_insert_self ON public.feedback_items;
CREATE POLICY fi_insert_self ON public.feedback_items FOR INSERT TO authenticated
  WITH CHECK (reporter_id = auth.uid());
DROP POLICY IF EXISTS fi_select_own_or_admin ON public.feedback_items;
CREATE POLICY fi_select_own_or_admin ON public.feedback_items FOR SELECT TO authenticated
  USING (reporter_id = auth.uid() OR public.has_permission('manage_system_settings'));
DROP POLICY IF EXISTS fi_update_admin ON public.feedback_items;
CREATE POLICY fi_update_admin ON public.feedback_items FOR UPDATE TO authenticated
  USING (public.has_permission('manage_system_settings'))
  WITH CHECK (public.has_permission('manage_system_settings'));
DROP POLICY IF EXISTS fi_delete_admin ON public.feedback_items;
CREATE POLICY fi_delete_admin ON public.feedback_items FOR DELETE TO authenticated
  USING (public.has_permission('manage_system_settings'));

DROP POLICY IF EXISTS fa_insert_self ON public.feedback_attachments;
CREATE POLICY fa_insert_self ON public.feedback_attachments FOR INSERT TO authenticated
  WITH CHECK (uploader_id = auth.uid() AND EXISTS (SELECT 1 FROM public.feedback_items fi
    WHERE fi.id = feedback_attachments.feedback_id AND fi.reporter_id = auth.uid()));
DROP POLICY IF EXISTS fa_select_owner_or_admin ON public.feedback_attachments;
CREATE POLICY fa_select_owner_or_admin ON public.feedback_attachments FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.feedback_items fi
    WHERE fi.id = feedback_attachments.feedback_id
      AND (fi.reporter_id = auth.uid() OR public.has_permission('manage_system_settings'))));
DROP POLICY IF EXISTS fa_delete_admin_or_owner ON public.feedback_attachments;
CREATE POLICY fa_delete_admin_or_owner ON public.feedback_attachments FOR DELETE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.feedback_items fi
    WHERE fi.id = feedback_attachments.feedback_id
      AND (fi.reporter_id = auth.uid() OR public.has_permission('manage_system_settings'))));

INSERT INTO storage.buckets (id, name, public)
VALUES ('feedback-attachments', 'feedback-attachments', false)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "feedback_storage_insert" ON storage.objects;
CREATE POLICY "feedback_storage_insert" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'feedback-attachments' AND EXISTS (SELECT 1 FROM public.feedback_items fi
    WHERE fi.id::text = (storage.foldername(name))[1] AND fi.reporter_id = auth.uid()));
DROP POLICY IF EXISTS "feedback_storage_select" ON storage.objects;
CREATE POLICY "feedback_storage_select" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'feedback-attachments' AND EXISTS (SELECT 1 FROM public.feedback_items fi
    WHERE fi.id::text = (storage.foldername(name))[1]
      AND (fi.reporter_id = auth.uid() OR public.has_permission('manage_system_settings'))));
DROP POLICY IF EXISTS "feedback_storage_delete" ON storage.objects;
CREATE POLICY "feedback_storage_delete" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'feedback-attachments' AND EXISTS (SELECT 1 FROM public.feedback_items fi
    WHERE fi.id::text = (storage.foldername(name))[1]
      AND (fi.reporter_id = auth.uid() OR public.has_permission('manage_system_settings'))));

REVOKE EXECUTE ON FUNCTION public.update_updated_at_column() FROM anon, authenticated, PUBLIC;