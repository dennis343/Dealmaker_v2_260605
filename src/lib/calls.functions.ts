import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

async function currentOrgId(userId: string): Promise<string> {
  const { data } = await supabaseAdmin
    .from("organization_members")
    .select("organization_id")
    .eq("user_id", userId)
    .eq("status", "active")
    .maybeSingle();
  if (!data) throw new Response("No org", { status: 403 });
  return data.organization_id as string;
}

async function hasPerm(userId: string, perm: string, orgId: string): Promise<boolean> {
  const { data } = await supabaseAdmin
    .from("organization_members")
    .select("roles!inner(name, permissions)")
    .eq("user_id", userId)
    .eq("organization_id", orgId)
    .maybeSingle();
  const role = (data as any)?.roles;
  if (!role) return false;
  const perms = (role.permissions ?? []) as string[];
  return role.name === "Super Admin" || perms.includes("all") || perms.includes(perm);
}

// ---------- Recordings ----------

export const listCallRecordings = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { scope?: "mine" | "team" | "all"; limit?: number }) =>
    z.object({ scope: z.enum(["mine", "team", "all"]).optional(), limit: z.number().int().min(1).max(200).optional() }).parse(d ?? {}))
  .handler(async ({ data, context }) => {
    const limit = data.limit ?? 50;
    let query = (context.supabase as any)
      .from("call_recordings")
      .select("id, started_at, duration_seconds, status, user_id, contact_id, case_id, organization_id")
      .order("started_at", { ascending: false })
      .limit(limit);
    if (data.scope === "mine") query = query.eq("user_id", context.userId);
    const { data: rows, error } = await query;
    if (error) throw new Response(error.message, { status: 500 });
    return { recordings: rows ?? [] };
  });

export const getCallRecording = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: rec, error } = await (context.supabase as any)
      .from("call_recordings")
      .select("*")
      .eq("id", data.id)
      .maybeSingle();
    if (error) throw new Response(error.message, { status: 500 });
    if (!rec) throw new Response("Nicht gefunden oder kein Zugriff", { status: 404 });

    let signedUrl: string | null = null;
    if (rec.storage_path) {
      const { data: signed } = await supabaseAdmin.storage
        .from("call-recordings")
        .createSignedUrl(rec.storage_path, 60 * 10);
      signedUrl = signed?.signedUrl ?? null;
    }
    return { recording: rec, signedUrl };
  });

// ---------- Recording Policies ----------

export const listRecordingPolicies = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const orgId = await currentOrgId(context.userId);
    const { data, error } = await (context.supabase as any)
      .from("recording_policies")
      .select("id, lead_source_id, pipeline_id, mode, consent_required_for_analysis, updated_at")
      .eq("organization_id", orgId)
      .order("updated_at", { ascending: false });
    if (error) throw new Response(error.message, { status: 500 });
    return { policies: data ?? [], orgId };
  });

export const upsertRecordingPolicy = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: {
    id?: string;
    leadSourceId?: string | null;
    pipelineId?: string | null;
    mode: "off" | "optional" | "required";
    consentRequiredForAnalysis: boolean;
  }) =>
    z.object({
      id: z.string().uuid().optional(),
      leadSourceId: z.string().uuid().nullable().optional(),
      pipelineId: z.string().uuid().nullable().optional(),
      mode: z.enum(["off", "optional", "required"]),
      consentRequiredForAnalysis: z.boolean(),
    }).parse(d))
  .handler(async ({ data, context }) => {
    const orgId = await currentOrgId(context.userId);
    if (!(await hasPerm(context.userId, "manage_recording_policies", orgId))) {
      throw new Response("Forbidden", { status: 403 });
    }
    const payload = {
      organization_id: orgId,
      lead_source_id: data.leadSourceId ?? null,
      pipeline_id: data.pipelineId ?? null,
      mode: data.mode,
      consent_required_for_analysis: data.consentRequiredForAnalysis,
    };
    if (data.id) {
      const { error } = await supabaseAdmin
        .from("recording_policies")
        .update({ ...payload, updated_at: new Date().toISOString() })
        .eq("id", data.id)
        .eq("organization_id", orgId);
      if (error) throw new Response(error.message, { status: 500 });
    } else {
      // True upsert against the (org, lead_source, pipeline) scope so
      // saving the default rule updates the existing row instead of
      // creating duplicates or hitting the unique constraint silently.
      const { error } = await supabaseAdmin
        .from("recording_policies")
        .upsert(
          { ...payload, updated_at: new Date().toISOString() },
          { onConflict: "organization_id,lead_source_id,pipeline_id" },
        );
      if (error) throw new Response(error.message, { status: 400 });
    }
    return { ok: true };
  });

export const deleteRecordingPolicy = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const orgId = await currentOrgId(context.userId);
    if (!(await hasPerm(context.userId, "manage_recording_policies", orgId))) {
      throw new Response("Forbidden", { status: 403 });
    }
    const { error } = await supabaseAdmin
      .from("recording_policies")
      .delete()
      .eq("id", data.id)
      .eq("organization_id", orgId);
    if (error) throw new Response(error.message, { status: 500 });
    return { ok: true };
  });

// ---------- Teams ----------

export const listTeams = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await (context.supabase as any)
      .from("teams")
      .select("id, name, lead_user_id, organization_id")
      .order("name");
    if (error) throw new Response(error.message, { status: 500 });
    const { data: members } = await (context.supabase as any)
      .from("team_members")
      .select("id, team_id, user_id");
    return { teams: data ?? [], members: members ?? [] };
  });

export const upsertTeam = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id?: string; name: string; leadUserId?: string | null }) =>
    z.object({
      id: z.string().uuid().optional(),
      name: z.string().min(1).max(120),
      leadUserId: z.string().uuid().nullable().optional(),
    }).parse(d))
  .handler(async ({ data, context }) => {
    const orgId = await currentOrgId(context.userId);
    if (!(await hasPerm(context.userId, "manage_users", orgId))) {
      throw new Response("Forbidden", { status: 403 });
    }
    const payload = { organization_id: orgId, name: data.name, lead_user_id: data.leadUserId ?? null };
    if (data.id) {
      const { error } = await supabaseAdmin
        .from("teams").update(payload).eq("id", data.id).eq("organization_id", orgId);
      if (error) throw new Response(error.message, { status: 500 });
      return { ok: true, id: data.id };
    }
    const { data: row, error } = await supabaseAdmin
      .from("teams").insert(payload).select("id").single();
    if (error) throw new Response(error.message, { status: 400 });
    return { ok: true, id: row.id };
  });

export const setTeamMember = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { teamId: string; userId: string; action: "add" | "remove" }) =>
    z.object({
      teamId: z.string().uuid(),
      userId: z.string().uuid(),
      action: z.enum(["add", "remove"]),
    }).parse(d))
  .handler(async ({ data, context }) => {
    const orgId = await currentOrgId(context.userId);
    if (!(await hasPerm(context.userId, "manage_users", orgId))) {
      throw new Response("Forbidden", { status: 403 });
    }
    if (data.action === "add") {
      const { error } = await supabaseAdmin
        .from("team_members")
        .upsert({ team_id: data.teamId, user_id: data.userId, organization_id: orgId }, { onConflict: "team_id,user_id" });
      if (error) throw new Response(error.message, { status: 400 });
    } else {
      const { error } = await supabaseAdmin
        .from("team_members")
        .delete()
        .eq("team_id", data.teamId)
        .eq("user_id", data.userId);
      if (error) throw new Response(error.message, { status: 500 });
    }
    return { ok: true };
  });

export const deleteTeam = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const orgId = await currentOrgId(context.userId);
    if (!(await hasPerm(context.userId, "manage_users", orgId))) {
      throw new Response("Forbidden", { status: 403 });
    }
    const { error } = await supabaseAdmin
      .from("teams").delete().eq("id", data.id).eq("organization_id", orgId);
    if (error) throw new Response(error.message, { status: 500 });
    return { ok: true };
  });

// ---------- Consents ----------

export const recordConsent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: {
    contactId?: string | null;
    caseId?: string | null;
    recordingAllowed: boolean;
    analysisAllowed: boolean;
    source?: string;
    consentText?: string;
  }) =>
    z.object({
      contactId: z.string().uuid().nullable().optional(),
      caseId: z.string().uuid().nullable().optional(),
      recordingAllowed: z.boolean(),
      analysisAllowed: z.boolean(),
      source: z.string().min(1).max(60).optional(),
      consentText: z.string().max(2000).optional(),
    }).parse(d))
  .handler(async ({ data, context }) => {
    const orgId = await currentOrgId(context.userId);
    const { data: row, error } = await supabaseAdmin
      .from("call_consents")
      .insert({
        organization_id: orgId,
        contact_id: data.contactId ?? null,
        case_id: data.caseId ?? null,
        granted_by_user_id: context.userId,
        recording_allowed: data.recordingAllowed,
        analysis_allowed: data.analysisAllowed,
        source: data.source ?? "verbal_in_call",
        consent_text: data.consentText ?? null,
      })
      .select("id, granted_at, recording_allowed, analysis_allowed")
      .single();
    if (error) throw new Response(error.message, { status: 400 });
    return { consent: row };
  });

// ---------- Transcript & Analysis ----------

export const getCallTranscript = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { recordingId: string }) => z.object({ recordingId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: tr } = await (context.supabase as any)
      .from("call_transcripts")
      .select("language, full_text, segments, speaker_stats, model_used, updated_at")
      .eq("recording_id", data.recordingId)
      .maybeSingle();
    const { data: an } = await (context.supabase as any)
      .from("call_analyses")
      .select("summary, key_points, next_actions, tags, crm_suggestions, sentiment, model_used, updated_at")
      .eq("recording_id", data.recordingId)
      .maybeSingle();
    return { transcript: tr, analysis: an };
  });

export const triggerTranscription = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { recordingId: string }) => z.object({ recordingId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    // Verify access via RLS-aware read
    const { data: rec } = await (context.supabase as any)
      .from("call_recordings").select("id, status").eq("id", data.recordingId).maybeSingle();
    if (!rec) throw new Response("Forbidden", { status: 403 });

    const url = `${process.env.SUPABASE_URL}/functions/v1/transcribe-recording`;
    const resp = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}` },
      body: JSON.stringify({ recording_id: data.recordingId }),
    });
    const body = await resp.json().catch(() => ({}));
    if (!resp.ok) throw new Response(body?.error ?? "Transcription failed", { status: resp.status });
    return body;
  });

export const triggerSummarization = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { recordingId: string }) => z.object({ recordingId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: rec } = await (context.supabase as any)
      .from("call_recordings").select("id").eq("id", data.recordingId).maybeSingle();
    if (!rec) throw new Response("Forbidden", { status: 403 });

    const url = `${process.env.SUPABASE_URL}/functions/v1/summarize-call`;
    const resp = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}` },
      body: JSON.stringify({ recording_id: data.recordingId }),
    });
    const body = await resp.json().catch(() => ({}));
    if (!resp.ok) throw new Response(body?.error ?? "Analyse fehlgeschlagen", { status: resp.status });
    return body;
  });

export const listConsentsForCase = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { caseId?: string; contactId?: string }) =>
    z.object({ caseId: z.string().uuid().optional(), contactId: z.string().uuid().optional() }).parse(d))
  .handler(async ({ data, context }) => {
    let q = (context.supabase as any)
      .from("call_consents")
      .select("id, granted_at, recording_allowed, analysis_allowed, source, granted_by_user_id, revoked_at")
      .order("granted_at", { ascending: false })
      .limit(20);
    if (data.caseId) q = q.eq("case_id", data.caseId);
    if (data.contactId) q = q.eq("contact_id", data.contactId);
    const { data: rows, error } = await q;
    if (error) throw new Response(error.message, { status: 500 });
    return { consents: rows ?? [] };
  });

// ---------- Coaching ----------

export const getCallCoaching = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { recordingId: string }) => z.object({ recordingId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: row } = await (context.supabase as any)
      .from("call_coaching")
      .select("*")
      .eq("recording_id", data.recordingId)
      .maybeSingle();
    return { coaching: row };
  });

export const triggerCoaching = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { recordingId: string }) => z.object({ recordingId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: rec } = await (context.supabase as any)
      .from("call_recordings").select("id").eq("id", data.recordingId).maybeSingle();
    if (!rec) throw new Response("Forbidden", { status: 403 });

    const url = `${process.env.SUPABASE_URL}/functions/v1/coach-call`;
    const resp = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}` },
      body: JSON.stringify({ recording_id: data.recordingId }),
    });
    const body = await resp.json().catch(() => ({}));
    if (!resp.ok) throw new Response(body?.error ?? "Coaching fehlgeschlagen", { status: resp.status });
    return body;
  });

export const updateSelfAssessment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { recordingId: string; text: string }) =>
    z.object({ recordingId: z.string().uuid(), text: z.string().max(4000) }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: rec } = await (context.supabase as any)
      .from("call_recordings").select("id, user_id, organization_id").eq("id", data.recordingId).maybeSingle();
    if (!rec) throw new Response("Forbidden", { status: 403 });
    if (rec.user_id !== context.userId) throw new Response("Nur Eigentümer", { status: 403 });

    const { error } = await supabaseAdmin
      .from("call_coaching")
      .upsert({
        organization_id: rec.organization_id,
        recording_id: data.recordingId,
        self_assessment: data.text,
      }, { onConflict: "recording_id" });
    if (error) throw new Response(error.message, { status: 500 });
    return { ok: true };
  });

export const updateManagerNotes = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { recordingId: string; text: string }) =>
    z.object({ recordingId: z.string().uuid(), text: z.string().max(4000) }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: rec } = await (context.supabase as any)
      .from("call_recordings").select("id, user_id, organization_id").eq("id", data.recordingId).maybeSingle();
    if (!rec) throw new Response("Forbidden", { status: 403 });

    const orgId = rec.organization_id as string;
    const isLead = await (async () => {
      const { data: t } = await supabaseAdmin.from("teams").select("id, lead_user_id, team_members!inner(user_id)")
        .eq("organization_id", orgId).eq("lead_user_id", context.userId).eq("team_members.user_id", rec.user_id);
      return (t?.length ?? 0) > 0;
    })();
    const isAdmin = await hasPerm(context.userId, "view_all_calls", orgId);
    if (!isLead && !isAdmin) throw new Response("Nur Teamleitung/Admin", { status: 403 });

    const { error } = await supabaseAdmin
      .from("call_coaching")
      .upsert({
        organization_id: orgId,
        recording_id: data.recordingId,
        manager_notes: data.text,
        manager_notes_by: context.userId,
        manager_notes_at: new Date().toISOString(),
      }, { onConflict: "recording_id" });
    if (error) throw new Response(error.message, { status: 500 });
    return { ok: true };
  });
