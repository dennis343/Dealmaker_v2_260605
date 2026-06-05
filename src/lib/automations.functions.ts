import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { requirePermission } from "@/integrations/supabase/permission-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { runAutomation } from "@/lib/automation-runner.server";
import { triggerGa4PipelineEvent } from "@/lib/ga4-pipeline-events.server";
import { auditLog } from "@/lib/audit.server";
import { assertOrgPermission } from "@/lib/org-context.server";

const requireAutomationAdmin = requirePermission("manage_system_settings");

/**
 * Execute all "on_enter_phase" automations for a deal that just moved to a new stage.
 */
export const executePhaseAutomations = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { dealId: string; stageId: string; manual?: boolean; automationId?: string }) =>
    z.object({
      dealId: z.string().uuid(),
      stageId: z.string().uuid(),
      manual: z.boolean().optional(),
      automationId: z.string().uuid().optional(),
    }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { userId } = context;
    const sb = supabaseAdmin;

    const { data: deal } = await sb.from("deals").select("organization_id, won_at, lost_at").eq("id", data.dealId).single();
    if (!deal) return { ok: false, error: "deal_not_found" };
    // SECURITY (K-1): verify caller is member of the deal's org with edit_leads
    // before any service-role action (email send, task create, video meeting,
    // owner notification). Without this, any logged-in user can trigger
    // automations on any deal of any tenant.
    await assertOrgPermission(userId, deal.organization_id, "edit_leads");
    if (deal.won_at || deal.lost_at) return { ok: true, executions: [] };

    // GA4 Pipeline-Event (non-blocking) — feuert auch wenn keine Automation für die Stage existiert
    triggerGa4PipelineEvent({
      organizationId: deal.organization_id,
      dealId: data.dealId,
      stageId: data.stageId,
    }).catch((err) => console.error("[GA4 Pipeline Event]", err));


    let q = sb.from("pipeline_phase_automations").select("*")
      .eq("stage_id", data.stageId)
      .eq("organization_id", deal.organization_id)
      .eq("is_active", true)
      .eq("trigger_type", "on_enter_phase");
    if (data.automationId) q = q.eq("id", data.automationId);
    const { data: automations } = await q;
    if (!automations?.length) return { ok: true, executions: [] };

    const results: any[] = [];
    for (const a of automations) {
      const r = await runAutomation({
        automation: a, dealId: data.dealId,
        triggeredByUserId: userId, manual: data.manual,
      });
      results.push({ automation_id: a.id, ...r });
    }
    return { ok: true, executions: results };
  });

export const listAutomationsForStage = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { stageId: string }) => z.object({ stageId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const { data: rows } = await supabase.from("pipeline_phase_automations").select("*").eq("stage_id", data.stageId);
    return { automations: rows ?? [] };
  });

// Strikte Allowlist-Validierung (H-6): client darf nur fachliche Spalten setzen,
// niemals organization_id/created_by/id/created_at. Diese werden serverseitig
// gesetzt; ein Angreifer könnte sonst Automationen für fremde Orgs erzeugen
// oder bestehende Datensätze überschreiben.
const AutomationUpsertSchema = z.object({
  id: z.string().uuid().optional(),
  stage_id: z.string().uuid(),
  name: z.string().min(1).max(200),
  is_active: z.boolean().optional(),
  trigger_type: z.enum([
    "on_enter_phase", "on_exit_phase", "scheduled", "on_deal_won", "on_deal_lost", "manual",
  ]),
  delay_days: z.number().int().min(0).max(365).optional(),
  repeat_enabled: z.boolean().optional(),
  repeat_every_days: z.number().int().min(0).max(365).optional(),
  max_repeats: z.number().int().min(0).max(100).optional(),
  only_business_days: z.boolean().optional(),
  execution_time: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/).optional().nullable(),
  skip_if_recent_contact_days: z.number().int().min(0).max(365).optional(),
  skip_if_open_task_exists: z.boolean().optional(),
  skip_if_do_not_contact: z.boolean().optional(),
  email_action: z.string().max(80).optional().nullable(),
  email_template_id: z.string().uuid().optional().nullable(),
  video_action: z.string().max(80).optional().nullable(),
  video_provider_preference: z.string().max(80).optional().nullable(),
  whatsapp_action: z.string().max(80).optional().nullable(),
  whatsapp_template_id: z.string().uuid().optional().nullable(),
  create_calendar_event: z.boolean().optional(),
  calendar_event_duration_minutes: z.number().int().min(0).max(480).optional(),
  calendar_event_title_template: z.string().max(500).optional().nullable(),
  create_task: z.boolean().optional(),
  task_title_template: z.string().max(500).optional().nullable(),
  task_due_in_days: z.number().int().min(0).max(365).optional(),
  notify_owner: z.boolean().optional(),
  escalation_target_role: z.string().max(80).optional().nullable(),
  webhook_event: z.string().max(120).optional().nullable(),
  write_timeline_entry: z.boolean().optional(),
  allow_repeat: z.boolean().optional(),
}).strict();

export const upsertAutomation = createServerFn({ method: "POST" })
  .middleware([requireAutomationAdmin])
  .inputValidator((d: unknown) => AutomationUpsertSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId, organizationId } = context;
    const { id, ...rest } = data;
    const payload: any = {
      ...rest,
      organization_id: organizationId,
      created_by: userId,
    };
    if (id) {
      const { data: row, error } = await supabase
        .from("pipeline_phase_automations")
        .update(payload)
        .eq("id", id)
        .eq("organization_id", organizationId)
        .select()
        .single();
      if (error) throw error;
      await auditLog({
        organizationId,
        actorUserId: userId,
        action: "automation.update",
        entityType: "pipeline_phase_automation",
        entityId: id,
        newValues: { name: payload.name, is_active: payload.is_active, trigger_type: payload.trigger_type },
      });
      return { automation: row };
    }
    const { data: row, error } = await supabase.from("pipeline_phase_automations").insert(payload).select().single();
    if (error) throw error;
    await auditLog({
      organizationId,
      actorUserId: userId,
      action: "automation.create",
      entityType: "pipeline_phase_automation",
      entityId: row?.id ?? null,
      newValues: { name: payload.name, is_active: payload.is_active, trigger_type: payload.trigger_type },
    });
    return { automation: row };
  });

export const deleteAutomation = createServerFn({ method: "POST" })
  .middleware([requireAutomationAdmin])
  .inputValidator((d: { id: string }) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId, organizationId } = context;
    const { error } = await supabase
      .from("pipeline_phase_automations")
      .delete()
      .eq("id", data.id)
      .eq("organization_id", organizationId);
    if (error) throw error;
    await auditLog({
      organizationId,
      actorUserId: userId,
      action: "automation.delete",
      entityType: "pipeline_phase_automation",
      entityId: data.id,
    });
    return { ok: true };
  });

export const listAutomationRuns = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { dealId: string; limit?: number }) =>
    z.object({ dealId: z.string().uuid(), limit: z.number().min(1).max(200).optional() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const { data: rows, error } = await supabase
      .from("automation_executions")
      .select("id, automation_id, status, trigger_type, email_status, video_status, task_status, error_message, executed_at, created_at, details, pipeline_phase_automations(name, stage_id)")
      .eq("deal_id", data.dealId)
      .order("created_at", { ascending: false })
      .limit(data.limit ?? 50);
    if (error) throw error;
    return { runs: rows ?? [] };
  });

/** Trockenlauf: berechnet, was die Automation jetzt tun würde, ohne Seiten­effekte. */
export const previewAutomation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { automationId: string; dealId: string }) =>
    z.object({ automationId: z.string().uuid(), dealId: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { userId } = context;
    const sb = supabaseAdmin;
    const { data: a } = await sb.from("pipeline_phase_automations").select("*").eq("id", data.automationId).maybeSingle();
    if (!a) throw new Error("Automation nicht gefunden");
    // SECURITY (K-1): caller must belong to the automation's org before we
    // dereference the deal and render PII (contact name/email/phone) into the
    // preview response.
    await assertOrgPermission(userId, a.organization_id, "view_all_leads");

    const { data: deal } = await sb.from("deals")
      .select("*, organization_id, contacts(full_name, email, phone, do_not_contact)")
      .eq("id", data.dealId)
      .eq("organization_id", a.organization_id)
      .maybeSingle();
    if (!deal) throw new Error("Lead nicht gefunden");

    const ownerId = deal.assigned_closer_id ?? deal.assigned_setter_id ?? deal.owner_id ?? userId;
    const { data: ownerProfile } = ownerId
      ? await sb.from("profiles").select("full_name, email").eq("id", ownerId).maybeSingle()
      : { data: null as any };
    const contact: any = deal.contacts ?? {};

    // Skip-Checks (Vorschau)
    const skips: { rule: string; would_skip: boolean; reason?: string }[] = [];
    if (a.skip_if_do_not_contact && contact.do_not_contact) {
      skips.push({ rule: "do_not_contact", would_skip: true, reason: "Kontakt ist als nicht kontaktieren markiert." });
    }
    if (!a.allow_repeat) {
      const { count } = await sb.from("automation_executions")
        .select("id", { head: true, count: "exact" })
        .eq("automation_id", a.id).eq("deal_id", data.dealId).eq("status", "completed");
      if ((count ?? 0) > 0) skips.push({ rule: "already_executed", would_skip: true, reason: "Wurde bereits ausgeführt." });
    }
    if (a.skip_if_open_task_exists) {
      const { count } = await sb.from("tasks").select("id", { head: true, count: "exact" })
        .eq("case_id", data.dealId).is("completed_at", null);
      if ((count ?? 0) > 0) skips.push({ rule: "open_task", would_skip: true, reason: "Offene Aufgabe existiert." });
    }

    // Video-Plan
    let videoPlan: any = { action: a.video_action, provider: null, status: "skipped" };
    if (a.video_action !== "none") {
      const { data: integ } = await sb.from("user_video_integrations").select("provider, status, manual_meeting_url, is_default")
        .eq("user_id", ownerId as string).eq("status", "active");
      let candidate: any = null;
      if (a.video_action === "manual_required") {
        candidate = (integ ?? []).find((i: any) => i.provider === "manual" && i.manual_meeting_url) ?? null;
      } else if (a.video_provider_preference === "owner_default") {
        candidate = (integ ?? []).sort((x: any) => x.is_default ? -1 : 1)[0] ?? null;
      } else {
        candidate = (integ ?? []).find((i: any) => i.provider === a.video_provider_preference) ?? null;
      }
      videoPlan = {
        action: a.video_action,
        provider: candidate?.provider ?? null,
        status: candidate ? "would_create" : "no_provider",
      };
    }

    // E-Mail-Render
    let emailPreview: any = null;
    if ((a.email_action === "send" || a.email_action === "draft") && a.email_template_id) {
      const { data: tpl } = await sb.from("email_templates").select("*").eq("id", a.email_template_id).maybeSingle();
      if (!tpl) emailPreview = { error: "Vorlage nicht gefunden." };
      else {
        const vars: Record<string, string> = {
          "lead.name": contact.full_name ?? "",
          "lead.email": contact.email ?? "",
          "lead.phone": contact.phone ?? "",
          "owner.name": ownerProfile?.full_name ?? "",
          "owner.email": ownerProfile?.email ?? "",
          "video.meeting_url": videoPlan.status === "would_create" ? "[wird beim Ausführen erzeugt]" : "",
        };
        const r = (tpl: string | null) => {
          if (!tpl) return { text: "", missing: [] as string[] };
          const missing: string[] = [];
          const text = tpl.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_, k) => {
            const v = vars[k];
            if (v === undefined || v === null || v === "") { missing.push(k); return `{{${k}}}`; }
            return v;
          });
          return { text, missing };
        };
        const subj = r(tpl.subject_template);
        const body = r(tpl.body_template);
        const missing = [...new Set([...subj.missing, ...body.missing])];
        emailPreview = {
          to: contact.email ?? null, subject: subj.text, body: body.text,
          missing, action_effective: missing.length ? "draft" : a.email_action,
          template_name: tpl.name,
        };
      }
    }

    // Task
    let taskPreview: any = null;
    if (a.create_task && a.task_title_template) {
      const vars: Record<string, string> = {
        "lead.name": contact.full_name ?? "", "lead.email": contact.email ?? "",
        "owner.name": ownerProfile?.full_name ?? "",
      };
      const text = a.task_title_template.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_: any, k: string) => vars[k] ?? `{{${k}}}`);
      taskPreview = {
        title: text,
        due_in_days: a.task_due_in_days ?? null,
        assignee: ownerProfile?.full_name ?? ownerProfile?.email ?? "—",
      };
    }

    return {
      automation: { id: a.id, name: a.name, trigger_type: a.trigger_type },
      deal: { id: deal.id, title: deal.title },
      skips, video: videoPlan, email: emailPreview, task: taskPreview,
      notify_owner: !!a.notify_owner,
      would_run: skips.length === 0,
    };
  });

/** Liste aktiver on_enter_phase-Automationen für mehrere Stages (für Bulk-UI). */
export const listAutomationsForStages = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { stageIds: string[] }) =>
    z.object({ stageIds: z.array(z.string().uuid()).min(1).max(50) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const { data: rows, error } = await supabase
      .from("pipeline_phase_automations")
      .select("id, name, stage_id, trigger_type, is_active, email_action, video_action, create_task, notify_owner")
      .in("stage_id", data.stageIds)
      .eq("is_active", true)
      .eq("trigger_type", "on_enter_phase");
    if (error) throw error;
    return { automations: rows ?? [] };
  });

/** Führt eine konkrete Automation manuell für eine Liste von Deals aus. */
export const bulkRunPhaseAutomation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { automationId: string; dealIds: string[] }) =>
    z.object({
      automationId: z.string().uuid(),
      dealIds: z.array(z.string().uuid()).min(1).max(200),
    }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { userId } = context;
    const sb = supabaseAdmin;
    const { data: a } = await sb.from("pipeline_phase_automations")
      .select("*").eq("id", data.automationId).maybeSingle();
    if (!a) return { ok: false, error: "automation_not_found" };
    // SECURITY (K-1): bulk-runner is gated by caller's org membership +
    // edit_leads permission. Eligible-filter additionally pins deals to the
    // automation's org, so cross-tenant dealIds in the input are dropped.
    await assertOrgPermission(userId, a.organization_id, "edit_leads");

    // Nur Deals derselben Phase und derselben Org wie die Automation berücksichtigen
    const { data: deals } = await sb.from("deals")
      .select("id, stage_id, organization_id, won_at, lost_at")
      .in("id", data.dealIds);
    const eligible = (deals ?? []).filter((d) =>
      d.stage_id === a.stage_id && d.organization_id === a.organization_id && !d.won_at && !d.lost_at,
    );
    const skippedIneligible = data.dealIds.length - eligible.length;

    const counts = { executed: 0, skipped: 0, deferred: 0, failed: 0, partial: 0 };
    for (const d of eligible) {
      try {
        const r: any = await runAutomation({
          automation: a, dealId: d.id, triggeredByUserId: userId, manual: true,
        });
        if (r.status === "completed") counts.executed++;
        else if (r.status === "partial_success") counts.partial++;
        else if (r.status === "skipped") counts.skipped++;
        else if (r.status === "deferred") counts.deferred++;
        else counts.failed++;
      } catch {
        counts.failed++;
      }
    }
    return { ok: true, total: data.dealIds.length, eligible: eligible.length, skipped_ineligible: skippedIneligible, counts };
  });
