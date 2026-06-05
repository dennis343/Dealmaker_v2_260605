CREATE OR REPLACE FUNCTION public.deal_stage_change_cleanup()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _a record;
  _due timestamptz;
  _exec_time time;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.stage_id IS DISTINCT FROM OLD.stage_id THEN
    -- Cancel old jobs of previous stage
    IF OLD.stage_id IS NOT NULL THEN
      UPDATE public.scheduled_automation_jobs
         SET status = 'cancelled', skipped_reason = 'phase_left', updated_at = now()
       WHERE deal_id = NEW.id AND stage_id = OLD.stage_id AND status = 'scheduled';
    END IF;

    -- Schedule new stale_in_phase jobs for new stage
    FOR _a IN
      SELECT * FROM public.pipeline_phase_automations
       WHERE stage_id = NEW.stage_id
         AND organization_id = NEW.organization_id
         AND is_active = true
         AND trigger_type = 'stale_in_phase'
    LOOP
      _exec_time := COALESCE(_a.execution_time, '09:00'::time);
      _due := (CURRENT_DATE + COALESCE(_a.delay_days, 1))::timestamp + _exec_time;

      -- Push to next Monday if weekend and only_business_days
      IF _a.only_business_days THEN
        WHILE EXTRACT(ISODOW FROM _due) > 5 LOOP
          _due := _due + interval '1 day';
        END LOOP;
      END IF;

      INSERT INTO public.scheduled_automation_jobs
        (organization_id, automation_id, deal_id, stage_id, due_at, status, repeat_number)
      VALUES
        (NEW.organization_id, _a.id, NEW.id, NEW.stage_id, _due, 'scheduled', 0)
      ON CONFLICT (automation_id, deal_id, repeat_number) DO NOTHING;
    END LOOP;
  END IF;
  RETURN NEW;
END $$;