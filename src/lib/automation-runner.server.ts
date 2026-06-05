// Wiederverwendbarer Automation-Runner. Wird von der user-getriggerten Server-Function
// (Phasenwechsel) UND vom Cron-Endpoint (stale_in_phase) genutzt.
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { createMeetingForIntegration } from "@/lib/video-providers.server";

function render(tpl: string | null | undefined, vars: Record<string, string>) {
  if (!tpl) return { text: "", missing: [] as string[] };
  const missing: string[] = [];
  const text = tpl.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_, key) => {
    const v = vars[key];
    if (v === undefined || v === null || v === "") { missing.push(key); return `{{${key}}}`; }
    return v;
  });
  return { text, missing };
}

function nextBusinessDay(date: Date): Date {
  const d = new Date(date);
  while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + 1);
  return d;
}

/** Liefert HH und MM einer Date in einer IANA-Zeitzone. */
function tzParts(date: Date, tz: string): { y: number; m: number; d: number; h: number; min: number; dow: number } {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hour12: false, weekday: "short",
  });
  const parts = Object.fromEntries(fmt.formatToParts(date).map((p) => [p.type, p.value]));
  const dowMap: Record<string, number> = { Sun:0, Mon:1, Tue:2, Wed:3, Thu:4, Fri:5, Sat:6 };
  return {
    y: Number(parts.year), m: Number(parts.month), d: Number(parts.day),
    h: Number(parts.hour === "24" ? "0" : parts.hour), min: Number(parts.minute),
    dow: dowMap[parts.weekday as string] ?? 0,
  };
}

function parseHHMM(s: string | null | undefined): number | null {
  if (!s) return null;
  const m = /^(\d{1,2}):(\d{2})$/.exec(s.trim()); if (!m) return null;
  const h = Number(m[1]), mi = Number(m[2]);
  if (h<0||h>23||mi<0||mi>59) return null;
  return h*60 + mi;
}

/**
 * Liefert null, wenn `now` innerhalb des erlaubten Sende-Fensters liegt,
 * sonst den nächsten erlaubten Zeitpunkt als ISO-String.
 */
export function nextAllowedSendTime(now: Date, a: any): string | null {
  const tz = a.quiet_hours_timezone || "Europe/Berlin";
  const startMin = parseHHMM(a.quiet_hours_start);
  const endMin = parseHHMM(a.quiet_hours_end);
  const businessOnly = !!a.only_business_days_send;
  const quiet = !!a.quiet_hours_enabled && startMin != null && endMin != null;
  if (!quiet && !businessOnly) return null;

  // Iteriere maximal 14 Tage in 5-Minuten-Schritten ab nächstem 5-Min-Slot
  let cursor = new Date(Math.ceil(now.getTime() / 300000) * 300000);
  for (let i = 0; i < 14 * 24 * 12; i++) {
    const p = tzParts(cursor, tz);
    const minutes = p.h * 60 + p.min;
    const isBusiness = p.dow >= 1 && p.dow <= 5;
    let inWindow = true;
    if (quiet) {
      // erlaubt = AUSSERHALB [start, end). Wenn end<=start, wickelt das Fenster über Mitternacht.
      const inQuiet = endMin! > startMin!
        ? (minutes >= startMin! && minutes < endMin!)
        : (minutes >= startMin! || minutes < endMin!);
      if (inQuiet) inWindow = false;
    }
    if (businessOnly && !isBusiness) inWindow = false;
    if (inWindow) {
      if (cursor.getTime() <= now.getTime() + 60000) return null; // jetzt ok
      return cursor.toISOString();
    }
    cursor = new Date(cursor.getTime() + 5 * 60000);
  }
  return null;
}

export type RunOpts = {
  automation: any;
  dealId: string;
  triggeredByUserId?: string | null;
  manual?: boolean;
  jobId?: string | null;
};

export async function runAutomation(opts: RunOpts) {
  const sb = supabaseAdmin;
  const { automation: a, dealId, manual } = opts;
  const triggeredBy = opts.triggeredByUserId ?? null;

  const { data: deal } = await sb.from("deals")
    .select("*, contacts(full_name, email, phone, do_not_contact)")
    .eq("id", dealId).single();
  if (!deal) return { status: "failed", reason: "deal_not_found" };
  if (deal.won_at || deal.lost_at) return { status: "skipped", reason: "deal_closed" };

  const ownerId = deal.assigned_closer_id ?? deal.assigned_setter_id ?? deal.owner_id ?? triggeredBy;
  const { data: ownerProfile } = ownerId
    ? await sb.from("profiles").select("full_name, email").eq("id", ownerId).maybeSingle()
    : { data: null as any };
  const contact: any = deal.contacts ?? {};

  // Skip-Regeln
  if (!a.allow_repeat && !manual) {
    const { count } = await sb.from("automation_executions")
      .select("id", { head: true, count: "exact" })
      .eq("automation_id", a.id).eq("deal_id", dealId).eq("status", "completed");
    if ((count ?? 0) > 0) {
      await timelineSkip(dealId, a, "Bereits ausgeführt für diesen Lead.");
      return { status: "skipped", reason: "already_executed" };
    }
  }
  if (a.skip_if_do_not_contact && contact.do_not_contact) {
    await timelineSkip(dealId, a, 'Kontakt ist als "nicht kontaktieren" markiert.');
    return { status: "skipped", reason: "do_not_contact" };
  }
  if (a.skip_if_open_task_exists) {
    const { count } = await sb.from("tasks").select("id", { head: true, count: "exact" })
      .eq("case_id", dealId).is("completed_at", null);
    if ((count ?? 0) > 0) {
      await timelineSkip(dealId, a, "Es gibt bereits eine offene Aufgabe.");
      return { status: "skipped", reason: "open_task_exists" };
    }
  }

  // Sende-Fenster (Quiet Hours) – nur wenn nicht manuell und tatsächlich gesendet wird
  const willSend =
    a.email_action === "send" || a.whatsapp_action === "send";
  if (!manual && willSend) {
    const dueAt = nextAllowedSendTime(new Date(), a);
    if (dueAt) {
      await sb.from("scheduled_automation_jobs").insert({
        organization_id: deal.organization_id, automation_id: a.id, deal_id: dealId,
        stage_id: a.stage_id, due_at: dueAt, status: "scheduled", repeat_number: 0,
      });
      await sb.from("automation_timeline_events").insert({
        organization_id: deal.organization_id, deal_id: dealId, automation_id: a.id,
        event_type: "deferred", title: "Automation verschoben (Sende-Fenster)",
        description: `Versand außerhalb des erlaubten Fensters – neuer Zeitpunkt: ${new Date(dueAt).toLocaleString("de-DE")}`,
        severity: "info",
      });
      return { status: "deferred", scheduled_for: dueAt };
    }
  }

  const { data: exec } = await sb.from("automation_executions").insert({
    organization_id: deal.organization_id, automation_id: a.id, deal_id: dealId,
    stage_id: a.stage_id, triggered_by: triggeredBy, trigger_type: a.trigger_type,
    status: "running",
  }).select("id").single();
  const execId = exec!.id;

  let videoUrl: string | null = null;
  let videoStatus: string | null = null;
  let candidate: any = null;

  // VIDEO
  if (a.video_action === "auto_create" || a.video_action === "manual_required") {
    const { data: integ } = await sb.from("user_video_integrations").select("*")
      .eq("user_id", ownerId as string)
      .eq("status", "active")
      .order("is_default", { ascending: false }).limit(5);

    if (a.video_action === "manual_required") {
      // Nur manuellen Fallback-Link verwenden, nie API
      candidate = integ?.find((i: any) => i.provider === "manual" && i.manual_meeting_url) ?? null;
    } else if (a.video_provider_preference === "owner_default") {
      candidate = integ?.[0] ?? null;
    } else {
      candidate = integ?.find((i: any) => i.provider === a.video_provider_preference) ?? null;
    }

    if (candidate?.provider === "manual" && candidate.manual_meeting_url) {
      videoUrl = candidate.manual_meeting_url; videoStatus = "manual_link";
    } else if (candidate && (candidate.provider === "google_meet" || candidate.provider === "zoom")) {
      const r = await createMeetingForIntegration(candidate, {
        topic: deal.title ?? "Termin",
        startTime: new Date(Date.now() + 24 * 3600_000).toISOString(),
        durationMinutes: 30, attendeeEmail: contact.email ?? undefined,
      });
      if (r.ok && r.url) { videoUrl = r.url; videoStatus = `${candidate.provider}_created`; }
      else videoStatus = `${candidate.provider}_failed:${r.error ?? "unknown"}`;
    } else {
      videoStatus = "no_provider";
    }
    if (videoUrl) {
      await sb.from("video_meetings").insert({
        organization_id: deal.organization_id, user_id: ownerId as string, deal_id: dealId,
        provider: candidate.provider, meeting_url: videoUrl,
        topic: deal.title ?? "Termin", status: "created", created_by: triggeredBy,
      } as any);
      await sb.from("automation_timeline_events").insert({
        organization_id: deal.organization_id, deal_id: dealId, automation_id: a.id, execution_id: execId,
        event_type: "video_created", title: "Videocall-Link bereitgestellt",
        description: videoUrl, severity: "success",
      });
    } else {
      await sb.from("automation_timeline_events").insert({
        organization_id: deal.organization_id, deal_id: dealId, automation_id: a.id, execution_id: execId,
        event_type: "video_missing", title: "Videocall-Link konnte nicht erzeugt werden",
        description: `Kein nutzbarer Videodienst (${videoStatus}).`, severity: "warning",
      });
    }
  }

  const baseVars: Record<string, string> = {
    "lead.name": contact.full_name ?? "",
    "lead.email": contact.email ?? "",
    "lead.phone": contact.phone ?? "",
    "owner.name": ownerProfile?.full_name ?? "",
    "owner.email": ownerProfile?.email ?? "",
    "video.meeting_url": videoUrl ?? "",
  };

  // EMAIL
  let emailStatus: string | null = null;
  if ((a.email_action === "send" || a.email_action === "draft") && a.email_template_id) {
    const { data: tpl } = await sb.from("email_templates").select("*").eq("id", a.email_template_id).maybeSingle();
    if (!tpl) emailStatus = "template_missing";
    else if (!contact.email) {
      emailStatus = "no_email_address";
      await sb.from("tasks").insert({
        organization_id: deal.organization_id, case_id: dealId, title: "E-Mail-Adresse ergänzen",
        assigned_to: ownerId, created_by: triggeredBy,
      } as any);
    } else {
      const subj = render(tpl.subject_template, baseVars);
      const body = render(tpl.body_template, baseVars);
      const missing = [...new Set([...subj.missing, ...body.missing])];
      const action = missing.length > 0 ? "draft" : a.email_action;
      if (action === "send") {
        await sb.rpc("enqueue_email", {
          queue_name: "transactional_emails",
          payload: {
            to: contact.email, subject: subj.text, html: body.text.replace(/\n/g, "<br>"),
            meta: { source: "automation", deal_id: dealId, automation_id: a.id },
          },
        });
        emailStatus = "queued";
        await sb.from("automation_timeline_events").insert({
          organization_id: deal.organization_id, deal_id: dealId, automation_id: a.id, execution_id: execId,
          event_type: "email_sent", title: `E-Mail gesendet: ${tpl.name}`, description: subj.text, severity: "success",
        });
      } else {
        emailStatus = "draft";
        await sb.from("automation_timeline_events").insert({
          organization_id: deal.organization_id, deal_id: dealId, automation_id: a.id, execution_id: execId,
          event_type: "email_draft", title: `E-Mail als Entwurf vorbereitet: ${tpl.name}`,
          description: missing.length ? `Fehlende Variablen: ${missing.join(", ")}` : subj.text,
          severity: missing.length ? "warning" : "info",
          metadata: { subject: subj.text, body: body.text, missing },
        });
      }
    }
  }

  // WHATSAPP (Vorbereitung – wa.me-Link in Timeline)
  let whatsappStatus: string | null = null;
  if (a.whatsapp_action === "draft" || a.whatsapp_action === "send") {
    if (!contact.phone) {
      whatsappStatus = "no_phone";
    } else {
      const tplText = a.whatsapp_template_id
        ? `Hallo {{lead.name}}, dein Termin-Link: {{video.meeting_url}}`
        : `Hallo {{lead.name}}, melde dich gerne bei Fragen.`;
      const rendered = render(tplText, baseVars);
      const phone = (contact.phone ?? "").replace(/[^0-9]/g, "");
      const link = `https://wa.me/${phone}?text=${encodeURIComponent(rendered.text)}`;
      whatsappStatus = a.whatsapp_action === "send" ? "send_not_implemented" : "draft";
      await sb.from("automation_timeline_events").insert({
        organization_id: deal.organization_id, deal_id: dealId, automation_id: a.id, execution_id: execId,
        event_type: "whatsapp_draft", title: "WhatsApp-Nachricht vorbereitet",
        description: rendered.text, severity: "info",
        metadata: { wa_link: link, action: a.whatsapp_action },
      });
    }
  }

  // TASK
  let taskStatus: string | null = null;
  if (a.create_task && a.task_title_template) {
    const titleR = render(a.task_title_template, baseVars);
    const due = a.task_due_in_days ? new Date(Date.now() + a.task_due_in_days * 86400_000).toISOString() : null;
    await sb.from("tasks").insert({
      organization_id: deal.organization_id, case_id: dealId,
      title: titleR.text, assigned_to: ownerId, created_by: triggeredBy, due_at: due,
    } as any);
    taskStatus = "created";
    await sb.from("automation_timeline_events").insert({
      organization_id: deal.organization_id, deal_id: dealId, automation_id: a.id, execution_id: execId,
      event_type: "task_created", title: `Aufgabe erstellt: ${titleR.text}`,
      description: due ? `Fällig: ${new Date(due).toLocaleDateString("de-DE")}` : null, severity: "success",
    });
  }

  if (a.notify_owner && ownerId) {
    await sb.from("notifications").insert({
      organization_id: deal.organization_id, user_id: ownerId, type: "lead_assigned",
      title: a.name ?? "Phasen-Automation",
      body: `Lead „${deal.title ?? ""}" hat eine Automation ausgelöst.`,
      link: `/leads/${dealId}`, entity_type: "deal", entity_id: dealId,
    });
  }
  if (a.webhook_event) {
    await sb.rpc("emit_event", {
      _organization_id: deal.organization_id,
      _event_type: a.webhook_event,
      _payload: { deal_id: dealId, automation_id: a.id, stage_id: a.stage_id },
    });
  }

  const finalStatus = (videoStatus === "no_provider" || emailStatus === "no_email_address" || whatsappStatus === "no_phone")
    ? "partial_success" : "completed";

  await sb.from("automation_executions").update({
    status: finalStatus, executed_at: new Date().toISOString(),
    email_status: emailStatus, video_status: videoStatus, task_status: taskStatus,
    details: { video: videoStatus, email: emailStatus, whatsapp: whatsappStatus, job_id: opts.jobId ?? null },
  }).eq("id", execId);

  if (a.write_timeline_entry) {
    await sb.from("automation_timeline_events").insert({
      organization_id: deal.organization_id, deal_id: dealId, automation_id: a.id, execution_id: execId,
      event_type: "automation_completed", title: `Automation ausgeführt: ${a.name ?? "Phasen-Automation"}`,
      severity: finalStatus === "completed" ? "success" : "warning",
    });
  }

  // Wiederholung planen (für stale_in_phase)
  if (a.trigger_type === "stale_in_phase" && a.repeat_enabled && a.repeat_every_days) {
    const repeatNumber = ((opts.jobId ? await getRepeatNumber(opts.jobId) : 0) ?? 0) + 1;
    if (!a.max_repeats || repeatNumber <= a.max_repeats) {
      let next = new Date(Date.now() + a.repeat_every_days * 86400_000);
      if (a.only_business_days) next = nextBusinessDay(next);
      await sb.from("scheduled_automation_jobs").insert({
        organization_id: deal.organization_id, automation_id: a.id, deal_id: dealId,
        stage_id: a.stage_id, due_at: next.toISOString(), status: "scheduled", repeat_number: repeatNumber,
      });
    }
  }

  return { status: finalStatus, execution_id: execId };
}

async function timelineSkip(dealId: string, a: any, description: string) {
  await supabaseAdmin.from("automation_timeline_events").insert({
    organization_id: a.organization_id, deal_id: dealId, automation_id: a.id,
    event_type: "skipped", title: "Automation übersprungen", description, severity: "skipped",
  });
}

async function getRepeatNumber(jobId: string): Promise<number | null> {
  const { data } = await supabaseAdmin.from("scheduled_automation_jobs")
    .select("repeat_number").eq("id", jobId).maybeSingle();
  return data?.repeat_number ?? null;
}

/** Verarbeitet alle fälligen scheduled_automation_jobs. Für Cron-Endpoint. */
export async function processDueScheduledJobs(limit = 25) {
  const sb = supabaseAdmin;
  const { data: jobs } = await sb.from("scheduled_automation_jobs")
    .select("*, pipeline_phase_automations(*)")
    .eq("status", "scheduled")
    .lte("due_at", new Date().toISOString())
    .order("due_at", { ascending: true })
    .limit(limit);

  if (!jobs?.length) return { processed: 0, results: [] };

  const results: any[] = [];
  for (const job of jobs as any[]) {
    const a = job.pipeline_phase_automations;
    if (!a || !a.is_active) {
      await sb.from("scheduled_automation_jobs").update({
        status: "skipped", skipped_reason: "automation_inactive_or_deleted", updated_at: new Date().toISOString(),
      }).eq("id", job.id);
      continue;
    }
    // Stage-Check: wenn Lead Phase verlassen hat → cancel
    const { data: deal } = await sb.from("deals").select("stage_id").eq("id", job.deal_id).maybeSingle();
    if (!deal || deal.stage_id !== job.stage_id) {
      await sb.from("scheduled_automation_jobs").update({
        status: "cancelled", skipped_reason: "phase_left", updated_at: new Date().toISOString(),
      }).eq("id", job.id);
      continue;
    }

    await sb.from("scheduled_automation_jobs").update({
      status: "running", last_checked_at: new Date().toISOString(),
    }).eq("id", job.id);

    try {
      const r = await runAutomation({ automation: a, dealId: job.deal_id, jobId: job.id });
      await sb.from("scheduled_automation_jobs").update({
        status: r.status === "skipped" ? "skipped" : "completed",
        skipped_reason: r.status === "skipped" ? (r as any).reason : null,
        executed_at: new Date().toISOString(),
      }).eq("id", job.id);
      results.push({ job_id: job.id, ...r });
    } catch (e: any) {
      await sb.from("scheduled_automation_jobs").update({
        status: "failed", error_message: String(e?.message ?? e),
      }).eq("id", job.id);
      results.push({ job_id: job.id, status: "failed", error: String(e?.message ?? e) });
    }
  }
  return { processed: jobs.length, results };
}
