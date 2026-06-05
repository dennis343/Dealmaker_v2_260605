// DSGVO-Modul — Server Functions.
// Verwaltung von Auskunfts-/Löschanträgen, Einwilligungs-Log und
// Aufbewahrungs-Regeln. Alle Funktionen sind org-scoped und erfordern
// `manage_system_settings`.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { assertOrgPermission } from "@/lib/org-context.server";
import { auditLog } from "@/lib/audit.server";

const ADMIN_PERM = "manage_system_settings";

// ── Requests ────────────────────────────────────────────────
export const listDsgvoRequests = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({ organizationId: z.string().uuid() }).parse(i))
  .handler(async ({ context, data }) => {
    await assertOrgPermission(context.userId, data.organizationId, ADMIN_PERM);
    const { data: rows, error } = await supabaseAdmin
      .from("dsgvo_requests")
      .select("*")
      .eq("organization_id", data.organizationId)
      .order("requested_at", { ascending: false })
      .limit(500);
    if (error) throw new Error(error.message);
    return rows ?? [];
  });

export const createDsgvoRequest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({
    organizationId: z.string().uuid(),
    requestType: z.enum(["export", "deletion"]),
    subjectType: z.enum(["lead", "contact", "user"]),
    subjectId: z.string().uuid().optional().nullable(),
    subjectEmail: z.string().email().max(255).optional().nullable(),
    dueAt: z.string().datetime().optional().nullable(),
    notes: z.string().max(2000).optional().nullable(),
  }).parse(i))
  .handler(async ({ context, data }) => {
    await assertOrgPermission(context.userId, data.organizationId, ADMIN_PERM);
    const { data: row, error } = await supabaseAdmin
      .from("dsgvo_requests")
      .insert({
        organization_id: data.organizationId,
        request_type: data.requestType,
        subject_type: data.subjectType,
        subject_id: data.subjectId ?? null,
        subject_email: data.subjectEmail ?? null,
        due_at: data.dueAt ?? null,
        notes: data.notes ?? null,
        requested_by: context.userId,
      })
      .select()
      .single();
    if (error) throw new Error(error.message);
    await auditLog({
      organizationId: data.organizationId,
      actorUserId: context.userId,
      action: "dsgvo.request.create",
      entityType: "dsgvo_request",
      entityId: row.id,
      newValues: { request_type: data.requestType, subject_type: data.subjectType },
    });
    return row;
  });

export const updateDsgvoRequest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({
    organizationId: z.string().uuid(),
    id: z.string().uuid(),
    status: z.enum(["open", "in_progress", "completed", "rejected"]).optional(),
    notes: z.string().max(2000).optional().nullable(),
    rejectionReason: z.string().max(500).optional().nullable(),
  }).parse(i))
  .handler(async ({ context, data }) => {
    await assertOrgPermission(context.userId, data.organizationId, ADMIN_PERM);
    const patch: Record<string, unknown> = {};
    if (data.status) {
      patch.status = data.status;
      if (data.status === "completed" || data.status === "rejected") {
        patch.completed_at = new Date().toISOString();
        patch.completed_by = context.userId;
      }
    }
    if (data.notes !== undefined) patch.notes = data.notes;
    if (data.rejectionReason !== undefined) patch.rejection_reason = data.rejectionReason;

    const { data: row, error } = await (supabaseAdmin as any)
      .from("dsgvo_requests")
      .update(patch)
      .eq("id", data.id)
      .eq("organization_id", data.organizationId)
      .select()
      .single();
    if (error) throw new Error(error.message);
    await auditLog({
      organizationId: data.organizationId,
      actorUserId: context.userId,
      action: "dsgvo.request.update",
      entityType: "dsgvo_request",
      entityId: data.id,
      newValues: patch,
    });
    return row;
  });

// Auskunft (Export) generieren — sammelt alle org-scoped Daten zu Subject.
export const fulfillDataExport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({
    organizationId: z.string().uuid(),
    id: z.string().uuid(),
  }).parse(i))
  .handler(async ({ context, data }) => {
    await assertOrgPermission(context.userId, data.organizationId, ADMIN_PERM);

    const { data: req, error: reqErr } = await supabaseAdmin
      .from("dsgvo_requests")
      .select("*")
      .eq("id", data.id)
      .eq("organization_id", data.organizationId)
      .single();
    if (reqErr || !req) throw new Error(reqErr?.message ?? "Antrag nicht gefunden");
    if (req.request_type !== "export") throw new Error("Nur Auskunftsanträge können exportiert werden.");

    const payload: Record<string, unknown> = {
      generated_at: new Date().toISOString(),
      subject_type: req.subject_type,
      subject_id: req.subject_id,
      subject_email: req.subject_email,
    };

    const db = supabaseAdmin as any;
    if (req.subject_type === "lead" && req.subject_id) {
      const [{ data: lead }, { data: calls }, { data: tasks }, { data: appts }, { data: consents }] = await Promise.all([
        db.from("leads").select("*").eq("id", req.subject_id).eq("organization_id", data.organizationId).maybeSingle(),
        db.from("calls").select("*").eq("lead_id", req.subject_id).eq("organization_id", data.organizationId).limit(500),
        db.from("tasks").select("*").eq("lead_id", req.subject_id).eq("organization_id", data.organizationId).limit(500),
        db.from("appointments").select("*").eq("lead_id", req.subject_id).eq("organization_id", data.organizationId).limit(500),
        db.from("dsgvo_consent_log").select("*").eq("subject_id", req.subject_id).eq("organization_id", data.organizationId).limit(500),
      ]);
      payload.lead = lead ?? null;
      payload.calls = calls ?? [];
      payload.tasks = tasks ?? [];
      payload.appointments = appts ?? [];
      payload.consents = consents ?? [];
    } else if (req.subject_email) {
      const { data: lead } = await db.from("leads").select("*").eq("organization_id", data.organizationId).eq("email", req.subject_email).limit(50);
      payload.leads = lead ?? [];
    }

    const { data: updated, error: updErr } = await (supabaseAdmin as any)
      .from("dsgvo_requests")
      .update({
        export_payload: payload as any,
        status: "completed",
        completed_at: new Date().toISOString(),
        completed_by: context.userId,
      })
      .eq("id", req.id)
      .eq("organization_id", data.organizationId)
      .select()
      .single();
    if (updErr) throw new Error(updErr.message);

    await auditLog({
      organizationId: data.organizationId,
      actorUserId: context.userId,
      action: "dsgvo.request.export_fulfilled",
      entityType: "dsgvo_request",
      entityId: req.id,
    });
    return updated;
  });

// ── Consent Log ────────────────────────────────────────────
export const listConsents = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({ organizationId: z.string().uuid() }).parse(i))
  .handler(async ({ context, data }) => {
    await assertOrgPermission(context.userId, data.organizationId, ADMIN_PERM);
    const { data: rows, error } = await supabaseAdmin
      .from("dsgvo_consent_log")
      .select("*")
      .eq("organization_id", data.organizationId)
      .order("recorded_at", { ascending: false })
      .limit(500);
    if (error) throw new Error(error.message);
    return rows ?? [];
  });

export const recordConsent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({
    organizationId: z.string().uuid(),
    subjectType: z.enum(["lead", "contact", "user"]),
    subjectId: z.string().uuid().optional().nullable(),
    subjectEmail: z.string().email().max(255).optional().nullable(),
    consentType: z.enum(["marketing", "recording", "tracking", "dpa", "other"]),
    granted: z.boolean(),
    source: z.string().max(255).optional().nullable(),
    evidence: z.record(z.string(), z.unknown()).optional().nullable(),
  }).parse(i))
  .handler(async ({ context, data }) => {
    await assertOrgPermission(context.userId, data.organizationId, ADMIN_PERM);
    const { data: row, error } = await supabaseAdmin
      .from("dsgvo_consent_log")
      .insert({
        organization_id: data.organizationId,
        subject_type: data.subjectType,
        subject_id: data.subjectId ?? null,
        subject_email: data.subjectEmail ?? null,
        consent_type: data.consentType,
        granted: data.granted,
        source: data.source ?? null,
        evidence: (data.evidence ?? null) as any,
        recorded_by: context.userId,
      })
      .select()
      .single();
    if (error) throw new Error(error.message);
    await auditLog({
      organizationId: data.organizationId,
      actorUserId: context.userId,
      action: "dsgvo.consent.record",
      entityType: "dsgvo_consent_log",
      entityId: row.id,
      newValues: { consent_type: data.consentType, granted: data.granted },
    });
    return row;
  });

// ── Retention ──────────────────────────────────────────────
export const listRetentionPolicies = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({ organizationId: z.string().uuid() }).parse(i))
  .handler(async ({ context, data }) => {
    await assertOrgPermission(context.userId, data.organizationId, ADMIN_PERM);
    const { data: rows, error } = await supabaseAdmin
      .from("dsgvo_retention_policies")
      .select("*")
      .eq("organization_id", data.organizationId)
      .order("entity");
    if (error) throw new Error(error.message);
    return rows ?? [];
  });

export const upsertRetentionPolicy = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({
    organizationId: z.string().uuid(),
    entity: z.enum(["leads", "calls", "messages", "tasks", "audit_logs", "call_recordings", "transcripts"]),
    retentionDays: z.number().int().min(0).max(36500),
    autoDelete: z.boolean(),
    notes: z.string().max(1000).optional().nullable(),
  }).parse(i))
  .handler(async ({ context, data }) => {
    await assertOrgPermission(context.userId, data.organizationId, ADMIN_PERM);
    const { data: row, error } = await supabaseAdmin
      .from("dsgvo_retention_policies")
      .upsert({
        organization_id: data.organizationId,
        entity: data.entity,
        retention_days: data.retentionDays,
        auto_delete: data.autoDelete,
        notes: data.notes ?? null,
        updated_by: context.userId,
      }, { onConflict: "organization_id,entity" })
      .select()
      .single();
    if (error) throw new Error(error.message);
    await auditLog({
      organizationId: data.organizationId,
      actorUserId: context.userId,
      action: "dsgvo.retention.upsert",
      entityType: "dsgvo_retention_policies",
      entityId: row.id,
      newValues: { entity: data.entity, retention_days: data.retentionDays, auto_delete: data.autoDelete },
    });
    return row;
  });
