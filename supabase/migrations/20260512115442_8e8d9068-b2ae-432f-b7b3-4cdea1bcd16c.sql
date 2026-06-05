-- ============================================================
-- v0.510: Demo-User Sicherheit, Tour-Fortschritt, Demo-Reset
-- ============================================================

-- 1) Tour-Fortschritt pro User: aktuelle Station persistieren
ALTER TABLE public.user_feature_tours
  ADD COLUMN IF NOT EXISTS step_index integer NOT NULL DEFAULT 0;

-- 2) Demo-User Rolle hart absichern: Permissions sind unveränderlich,
--    Name darf nicht umbenannt werden, is_system_role bleibt true.
CREATE OR REPLACE FUNCTION public.lock_demo_user_role()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  allowed jsonb := '["view_dashboard","view_all_leads","view_sensitive_fields","view_debt_amount","view_notes","view_audit_logs","demo_mode"]'::jsonb;
BEGIN
  -- INSERT: erzwinge Allowlist + system flag
  IF TG_OP = 'INSERT' AND NEW.name = 'Demo-User' THEN
    NEW.permissions := allowed;
    NEW.is_system_role := true;
    RETURN NEW;
  END IF;

  -- UPDATE: Demo-User-Rolle darf inhaltlich nicht verändert werden
  IF TG_OP = 'UPDATE' THEN
    IF OLD.name = 'Demo-User' OR NEW.name = 'Demo-User' THEN
      -- Name-Wechsel zu/von Demo-User komplett verbieten
      IF OLD.name <> NEW.name THEN
        RAISE EXCEPTION 'Demo-User Rolle kann nicht umbenannt werden';
      END IF;
      -- Erlaubt sind nur exakt die definierten Permissions
      IF NEW.permissions <> allowed THEN
        RAISE EXCEPTION 'Demo-User Permissions sind festgesetzt und können nicht erweitert werden';
      END IF;
      NEW.is_system_role := true;
    END IF;
    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_lock_demo_user_role ON public.roles;
CREATE TRIGGER trg_lock_demo_user_role
BEFORE INSERT OR UPDATE ON public.roles
FOR EACH ROW EXECUTE FUNCTION public.lock_demo_user_role();

-- Konsistenz: bestehende Demo-User-Rollen zwingend auf Allowlist setzen
UPDATE public.roles
SET permissions = '["view_dashboard","view_all_leads","view_sensitive_fields","view_debt_amount","view_notes","view_audit_logs","demo_mode"]'::jsonb,
    is_system_role = true
WHERE name = 'Demo-User';

-- 3) Self-Eskalation verhindern: ein User darf seine eigene Mitgliedschaft
--    (insbesondere role_id) niemals selbst ändern.
CREATE OR REPLACE FUNCTION public.prevent_self_role_change()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND auth.uid() IS NOT NULL AND OLD.user_id = auth.uid() THEN
    IF NEW.role_id IS DISTINCT FROM OLD.role_id
       OR NEW.status IS DISTINCT FROM OLD.status THEN
      RAISE EXCEPTION 'Eigene Rolle/Mitgliedschaft kann nicht selbst geändert werden';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_self_role_change ON public.organization_members;
CREATE TRIGGER trg_prevent_self_role_change
BEFORE UPDATE ON public.organization_members
FOR EACH ROW EXECUTE FUNCTION public.prevent_self_role_change();

-- 4) Demo-User darf zudem nicht in eine andere Rolle (höhere Rechte)
--    überführt werden, wenn er sich selbst zuweist – siehe oben.
--    Zusätzlich: ein Demo-User darf nicht zugleich eine zweite, höher
--    privilegierte Mitgliedschaft in derselben Org erhalten – dafür sorgt
--    bereits die UNIQUE-Logik (ein Member-Eintrag pro user/org), wir
--    dokumentieren es hier nur.

-- 5) Reset der Demo-Umgebung – callable von Admins (manage_users):
--    setzt Tour-Fortschritt aller Demo-User der Org zurück und entfernt
--    von Demo-Usern erzeugte Inhalte (Notizen, Tasks, Feedback).
CREATE OR REPLACE FUNCTION public.reset_demo_environment(p_org_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_demo_user_ids uuid[];
  v_tour_count int := 0;
  v_notes_count int := 0;
  v_tasks_count int := 0;
  v_feedback_count int := 0;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Nicht authentifiziert';
  END IF;

  -- Rechteprüfung: Aufrufer braucht manage_users in der Ziel-Org
  IF NOT public.has_permission('manage_users', p_org_id) THEN
    RAISE EXCEPTION 'Keine Berechtigung (manage_users erforderlich)';
  END IF;

  -- Alle Demo-User dieser Org einsammeln
  SELECT COALESCE(array_agg(om.user_id), ARRAY[]::uuid[])
    INTO v_demo_user_ids
  FROM public.organization_members om
  JOIN public.roles r ON r.id = om.role_id
  WHERE om.organization_id = p_org_id
    AND r.name = 'Demo-User';

  -- Tour zurücksetzen (für jeden Demo-User dieser Org)
  IF array_length(v_demo_user_ids, 1) > 0 THEN
    UPDATE public.user_feature_tours
       SET status = 'pending', step_index = 0,
           started_at = NULL, completed_at = NULL,
           updated_at = now()
     WHERE user_id = ANY(v_demo_user_ids);
    GET DIAGNOSTICS v_tour_count = ROW_COUNT;

    -- Von Demo-Usern in dieser Org erzeugte Inhalte entfernen
    DELETE FROM public.notes
     WHERE organization_id = p_org_id
       AND user_id = ANY(v_demo_user_ids);
    GET DIAGNOSTICS v_notes_count = ROW_COUNT;

    DELETE FROM public.tasks
     WHERE organization_id = p_org_id
       AND created_by = ANY(v_demo_user_ids);
    GET DIAGNOSTICS v_tasks_count = ROW_COUNT;

    DELETE FROM public.feedback_items
     WHERE organization_id = p_org_id
       AND reporter_id = ANY(v_demo_user_ids);
    GET DIAGNOSTICS v_feedback_count = ROW_COUNT;
  END IF;

  -- Audit-Log
  INSERT INTO public.audit_logs (organization_id, user_id, action, entity_type, entity_id, metadata)
  VALUES (p_org_id, v_caller, 'demo_environment_reset', 'organization', p_org_id,
          jsonb_build_object(
            'demo_users', COALESCE(array_length(v_demo_user_ids, 1), 0),
            'tours_reset', v_tour_count,
            'notes_deleted', v_notes_count,
            'tasks_deleted', v_tasks_count,
            'feedback_deleted', v_feedback_count
          ));

  RETURN jsonb_build_object(
    'ok', true,
    'demo_users', COALESCE(array_length(v_demo_user_ids, 1), 0),
    'tours_reset', v_tour_count,
    'notes_deleted', v_notes_count,
    'tasks_deleted', v_tasks_count,
    'feedback_deleted', v_feedback_count
  );
END;
$$;

REVOKE ALL ON FUNCTION public.reset_demo_environment(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.reset_demo_environment(uuid) TO authenticated;