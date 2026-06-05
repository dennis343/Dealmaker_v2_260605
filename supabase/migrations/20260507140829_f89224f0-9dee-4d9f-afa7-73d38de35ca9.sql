-- Notifications table
CREATE TYPE public.notification_type AS ENUM (
  'lead_assigned', 'task_assigned', 'deal_won', 'deal_lost', 'deal_stage_changed', 'system'
);

CREATE TABLE public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  user_id uuid NOT NULL,
  type public.notification_type NOT NULL,
  title text NOT NULL,
  body text,
  link text,
  entity_type text,
  entity_id uuid,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_notif_user_unread ON public.notifications(user_id, read_at, created_at DESC);
CREATE INDEX idx_notif_user_recent ON public.notifications(user_id, created_at DESC);

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

CREATE POLICY notif_select_self ON public.notifications
  FOR SELECT USING (user_id = auth.uid());
CREATE POLICY notif_update_self ON public.notifications
  FOR UPDATE USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY notif_delete_self ON public.notifications
  FOR DELETE USING (user_id = auth.uid());
-- Inserts only via SECURITY DEFINER triggers (no INSERT policy = blocked for users)

-- Realtime
ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
ALTER TABLE public.notifications REPLICA IDENTITY FULL;

-- Helper to insert a notification (SECURITY DEFINER so triggers can write)
CREATE OR REPLACE FUNCTION public.create_notification(
  _org uuid, _user uuid, _type public.notification_type,
  _title text, _body text, _link text, _entity_type text, _entity_id uuid
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE _id uuid;
BEGIN
  IF _user IS NULL THEN RETURN NULL; END IF;
  INSERT INTO public.notifications(organization_id, user_id, type, title, body, link, entity_type, entity_id)
  VALUES (_org, _user, _type, _title, _body, _link, _entity_type, _entity_id)
  RETURNING id INTO _id;
  RETURN _id;
END $$;

-- Deals: assignment + won/lost + stage change
CREATE OR REPLACE FUNCTION public.trg_deal_notify()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  _link text := '/leads/' || NEW.id;
  _title text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.assigned_setter_id IS NOT NULL AND NEW.assigned_setter_id <> COALESCE(NEW.created_by, '00000000-0000-0000-0000-000000000000'::uuid) THEN
      PERFORM public.create_notification(NEW.organization_id, NEW.assigned_setter_id, 'lead_assigned',
        'Neuer Lead zugewiesen', COALESCE(NEW.title, 'Lead'), _link, 'deal', NEW.id);
    END IF;
    IF NEW.assigned_closer_id IS NOT NULL AND NEW.assigned_closer_id <> NEW.assigned_setter_id THEN
      PERFORM public.create_notification(NEW.organization_id, NEW.assigned_closer_id, 'lead_assigned',
        'Neuer Lead als Closer', COALESCE(NEW.title, 'Lead'), _link, 'deal', NEW.id);
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    -- Setter assignment changed
    IF NEW.assigned_setter_id IS DISTINCT FROM OLD.assigned_setter_id AND NEW.assigned_setter_id IS NOT NULL THEN
      PERFORM public.create_notification(NEW.organization_id, NEW.assigned_setter_id, 'lead_assigned',
        'Lead an dich zugewiesen', COALESCE(NEW.title, 'Lead'), _link, 'deal', NEW.id);
    END IF;
    IF NEW.assigned_closer_id IS DISTINCT FROM OLD.assigned_closer_id AND NEW.assigned_closer_id IS NOT NULL THEN
      PERFORM public.create_notification(NEW.organization_id, NEW.assigned_closer_id, 'lead_assigned',
        'Closing-Lead zugewiesen', COALESCE(NEW.title, 'Lead'), _link, 'deal', NEW.id);
    END IF;
    -- Won
    IF NEW.won_at IS NOT NULL AND OLD.won_at IS NULL THEN
      _title := 'Mandat gewonnen: ' || COALESCE(NEW.title, 'Lead');
      PERFORM public.create_notification(NEW.organization_id, NEW.assigned_closer_id, 'deal_won', _title, NULL, _link, 'deal', NEW.id);
      IF NEW.assigned_setter_id IS DISTINCT FROM NEW.assigned_closer_id THEN
        PERFORM public.create_notification(NEW.organization_id, NEW.assigned_setter_id, 'deal_won', _title, NULL, _link, 'deal', NEW.id);
      END IF;
    END IF;
    -- Lost
    IF NEW.lost_at IS NOT NULL AND OLD.lost_at IS NULL THEN
      _title := 'Lead verloren: ' || COALESCE(NEW.title, 'Lead');
      PERFORM public.create_notification(NEW.organization_id, NEW.assigned_closer_id, 'deal_lost', _title, NEW.lost_reason, _link, 'deal', NEW.id);
      IF NEW.assigned_setter_id IS DISTINCT FROM NEW.assigned_closer_id THEN
        PERFORM public.create_notification(NEW.organization_id, NEW.assigned_setter_id, 'deal_lost', _title, NEW.lost_reason, _link, 'deal', NEW.id);
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_deal_notify ON public.deals;
CREATE TRIGGER trg_deal_notify
AFTER INSERT OR UPDATE ON public.deals
FOR EACH ROW EXECUTE FUNCTION public.trg_deal_notify();

-- Tasks: notify assignee
CREATE OR REPLACE FUNCTION public.trg_task_notify()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  _link text;
BEGIN
  IF NEW.assigned_to IS NULL THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND NEW.assigned_to IS NOT DISTINCT FROM OLD.assigned_to THEN RETURN NEW; END IF;
  IF NEW.assigned_to = COALESCE(NEW.created_by, '00000000-0000-0000-0000-000000000000'::uuid) AND TG_OP = 'INSERT' THEN
    RETURN NEW; -- don't notify self for own tasks
  END IF;
  _link := CASE WHEN NEW.case_id IS NOT NULL THEN '/leads/' || NEW.case_id ELSE '/tasks' END;
  PERFORM public.create_notification(NEW.organization_id, NEW.assigned_to, 'task_assigned',
    'Neue Aufgabe: ' || NEW.title, NEW.description, _link, 'task', NEW.id);
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_task_notify ON public.tasks;
CREATE TRIGGER trg_task_notify
AFTER INSERT OR UPDATE OF assigned_to ON public.tasks
FOR EACH ROW EXECUTE FUNCTION public.trg_task_notify();