ALTER TYPE public.task_type ADD VALUE IF NOT EXISTS 'appointment';

DO $$ BEGIN
  CREATE TYPE public.changelog_category AS ENUM ('security','feature','improvement','fix');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS public.app_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  version text NOT NULL UNIQUE,
  released_at timestamptz NOT NULL DEFAULT now(),
  summary text NOT NULL,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.changelog_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  version_id uuid NOT NULL REFERENCES public.app_versions(id) ON DELETE CASCADE,
  category public.changelog_category NOT NULL,
  title text NOT NULL,
  description text,
  position integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_changelog_version ON public.changelog_entries(version_id);

ALTER TABLE public.app_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.changelog_entries ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS appv_read ON public.app_versions;
CREATE POLICY appv_read ON public.app_versions FOR SELECT USING (auth.uid() IS NOT NULL);
DROP POLICY IF EXISTS appv_admin ON public.app_versions;
CREATE POLICY appv_admin ON public.app_versions FOR ALL
  USING (EXISTS (SELECT 1 FROM public.organization_members m JOIN public.roles r ON r.id = m.role_id
                 WHERE m.user_id = auth.uid() AND r.name IN ('Super Admin','Admin')))
  WITH CHECK (EXISTS (SELECT 1 FROM public.organization_members m JOIN public.roles r ON r.id = m.role_id
                 WHERE m.user_id = auth.uid() AND r.name IN ('Super Admin','Admin')));

DROP POLICY IF EXISTS chl_read ON public.changelog_entries;
CREATE POLICY chl_read ON public.changelog_entries FOR SELECT USING (auth.uid() IS NOT NULL);
DROP POLICY IF EXISTS chl_admin ON public.changelog_entries;
CREATE POLICY chl_admin ON public.changelog_entries FOR ALL
  USING (EXISTS (SELECT 1 FROM public.organization_members m JOIN public.roles r ON r.id = m.role_id
                 WHERE m.user_id = auth.uid() AND r.name IN ('Super Admin','Admin')))
  WITH CHECK (EXISTS (SELECT 1 FROM public.organization_members m JOIN public.roles r ON r.id = m.role_id
                 WHERE m.user_id = auth.uid() AND r.name IN ('Super Admin','Admin')));

DO $$
DECLARE v_id uuid;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.app_versions WHERE version='0.300') THEN
    INSERT INTO public.app_versions(version, summary) VALUES ('0.300','Initiale Plattform Verbracken CRM') RETURNING id INTO v_id;
    INSERT INTO public.changelog_entries(version_id, category, title, description, position) VALUES
      (v_id,'feature','Mandanten-CRM Grundgerüst','Pipelines, Leads, Kontakte, Aufgaben, Notizen, Volltextsuche.',1),
      (v_id,'security','Rollen- und Mitgliedschaftsmodell','Org-basierte RLS auf allen Tabellen.',2),
      (v_id,'feature','Audit-Logging','Veränderungen an Kerndaten werden protokolliert.',3);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.app_versions WHERE version='0.301') THEN
    INSERT INTO public.app_versions(version, summary) VALUES ('0.301','E-Mail-Infrastruktur') RETURNING id INTO v_id;
    INSERT INTO public.changelog_entries(version_id, category, title, description, position) VALUES
      (v_id,'feature','Transaktionale E-Mail-Queue','Outbound-Queue mit Retry und Statusverfolgung.',1),
      (v_id,'security','Domain-Verifizierung','Versand nur über notify.beleg.eskalator.ag.',2);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.app_versions WHERE version='0.302') THEN
    INSERT INTO public.app_versions(version, summary) VALUES ('0.302','Strukturierte Anrufdokumentation') RETURNING id INTO v_id;
    INSERT INTO public.changelog_entries(version_id, category, title, description, position) VALUES
      (v_id,'feature','Call-Dialog Opening/Setting/Closing','Strukturierte Anrufergebnisse mit automatischen Flags.',1),
      (v_id,'improvement','Kennzahlen im Sales-Controlling','Anrufversuche, Erreichungsraten, No-Shows live.',2);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.app_versions WHERE version='0.303') THEN
    INSERT INTO public.app_versions(version, summary) VALUES ('0.303','Konfigurierbares Lead-Scoring') RETURNING id INTO v_id;
    INSERT INTO public.changelog_entries(version_id, category, title, description, position) VALUES
      (v_id,'feature','Regelbasiertes Scoring','Admin pflegt Scoring-Regeln, Score wird automatisch berechnet.',1),
      (v_id,'feature','Score-Badge','Cold/Warm/Hot/Critical in Listen und Detailansichten.',2);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.app_versions WHERE version='0.304') THEN
    INSERT INTO public.app_versions(version, summary) VALUES ('0.304','Sicherer Admin-Bootstrap') RETURNING id INTO v_id;
    INSERT INTO public.changelog_entries(version_id, category, title, description, position) VALUES
      (v_id,'security','Self-Sign-in deaktiviert','Login nur für freigegebene Konten.',1),
      (v_id,'security','Initialer Super-Admin','Bootstrap-Konto dennis@eskalator.ag.',2);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.app_versions WHERE version='0.305') THEN
    INSERT INTO public.app_versions(version, summary) VALUES ('0.305','Calendly-Integration') RETURNING id INTO v_id;
    INSERT INTO public.changelog_entries(version_id, category, title, description, position) VALUES
      (v_id,'feature','Calendly-Webhook','Eingehende Termine werden auf Leads gematcht und erzeugen Aufgaben.',1),
      (v_id,'security','HMAC-Signaturprüfung','Webhook-Aufrufe per HMAC-SHA256 verifiziert.',2),
      (v_id,'feature','Termin-Dashboard','Heute & Demnächst inkl. Lead-Verknüpfung.',3),
      (v_id,'feature','Admin Calendly-Status','Health-Check, Webhook-URL und Eventlog.',4);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.app_versions WHERE version='0.306') THEN
    INSERT INTO public.app_versions(version, summary) VALUES ('0.306','Versionierung & Bugfixes') RETURNING id INTO v_id;
    INSERT INTO public.changelog_entries(version_id, category, title, description, position) VALUES
      (v_id,'feature','Changelog-Dashboard','Neue Navigation "Changelog" mit Versionshistorie.',1),
      (v_id,'fix','Aufgabentyp Termin','Fehlender Enum-Wert "appointment" für Calendly-Tasks ergänzt.',2),
      (v_id,'improvement','Versionsanzeige im Sidebar','Aktuelle App-Version wird unten in der Navigation angezeigt.',3);
  END IF;
END $$;