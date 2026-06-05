// Cron: detects no-show appointments from outreach campaigns and reactivates contacts.
import { checkCronAuth } from "@/lib/cron-auth.server";
// Trigger: pg_cron every 30 minutes via apikey header (Supabase anon).
// Logic:
//   1. Find outreach_campaign_contacts with outcome='termin_gebucht' whose
//      linked appointment task (type='appointment') is past due_at + 60min and still 'open'
//   2. Mark contact status='not_reached', outcome='no_show', set next_attempt_at = +24h
//   3. Create reactivation task (type='call', priority='high') for the assignee
//   4. Notify the rep
import { createFileRoute } from "@tanstack/react-router";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

const REACTIVATION_DELAY_HOURS = 24;
const NO_SHOW_GRACE_MIN = 60;

export const Route = createFileRoute("/api/public/hooks/outreach-no-show-check")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authErr = checkCronAuth(request);
        if (authErr) return authErr;

        const cutoff = new Date(Date.now() - NO_SHOW_GRACE_MIN * 60_000).toISOString();

        // Campaign contacts with booked appointments that may be no-shows.
        // Picker sets status='reached' for termin_gebucht so this query can find them later.
        const { data: contacts, error } = await supabaseAdmin
          .from("outreach_campaign_contacts")
          .select(`
            id, deal_id, assigned_to, campaign_id,
            outreach_campaigns!inner(organization_id, name, retry_delay_hours)
          `)
          .eq("outcome", "termin_gebucht")
          .eq("status", "reached")
          .limit(200);

        if (error) {
          console.error("[no-show-check] query error", error);
          return Response.json({ ok: false, error: error.message }, { status: 500 });
        }

        let processed = 0;
        const errors: string[] = [];

        for (const c of contacts ?? []) {
          try {
            const camp = (c as any).outreach_campaigns;
            const orgId = camp?.organization_id;
            if (!orgId) continue;

            // Find any open appointment task for this deal whose due_at is past the grace cutoff
            const { data: appts } = await supabaseAdmin
              .from("tasks")
              .select("id, due_at, status")
              .eq("organization_id", orgId)
              .eq("case_id", c.deal_id)
              .eq("type", "appointment")
              .eq("status", "open")
              .lt("due_at", cutoff)
              .order("due_at", { ascending: false })
              .limit(1);

            const noShow = (appts ?? [])[0];
            if (!noShow) continue;

            const delayHours = camp?.retry_delay_hours ?? REACTIVATION_DELAY_HOURS;
            const nextAt = new Date(Date.now() + delayHours * 3600 * 1000).toISOString();

            // 1) Mark contact no-show + schedule retry
            await supabaseAdmin.from("outreach_campaign_contacts").update({
              status: "not_reached",
              outcome: "no_show",
              outcome_notes: `Termin am ${noShow.due_at ? new Date(noShow.due_at).toLocaleString("de-DE") : "?"} nicht wahrgenommen.`,
              next_attempt_at: nextAt,
            }).eq("id", c.id);

            // 2) Close the missed appointment task
            await supabaseAdmin.from("tasks").update({
              status: "canceled",
              completed_at: new Date().toISOString(),
            }).eq("id", noShow.id);

            // 3) Create reactivation call task
            const { data: newTask } = await supabaseAdmin.from("tasks").insert({
              organization_id: orgId,
              case_id: c.deal_id,
              assigned_to: c.assigned_to,
              created_by: c.assigned_to,
              title: "🔁 No-Show – Reaktivierung anrufen",
              description: `Lead ist nicht zum Termin erschienen (${camp?.name ?? "Kampagne"}). In ${delayHours}h erneut versuchen.`,
              type: "call",
              priority: "high",
              status: "open",
              auto_generated: true,
              ai_reason: "Automatische No-Show-Reaktivierung aus Outreach-Kampagne.",
              due_at: nextAt,
            }).select("id").single();

            // 4) Notify rep
            if (c.assigned_to) {
              await supabaseAdmin.from("notifications").insert({
                organization_id: orgId,
                user_id: c.assigned_to,
                type: "task_assigned",
                title: "🔁 No-Show – Reaktivierung geplant",
                body: `Lead aus "${camp?.name ?? "Kampagne"}" hat den Termin verpasst. Reaktivierung in ${delayHours}h.`,
                link: `/leads/${c.deal_id}`,
                entity_type: "task",
                entity_id: newTask?.id ?? null,
              });
            }

            processed += 1;
          } catch (e: any) {
            errors.push(`${c.id}: ${e?.message ?? e}`);
          }
        }

        return Response.json({ ok: true, processed, errors });
      },
    },
  },
});
