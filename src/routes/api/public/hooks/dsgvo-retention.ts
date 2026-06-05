// DSGVO Retention-Cron — löscht abgelaufene Daten gemäß
// dsgvo_retention_policies (nur Regeln mit auto_delete=true).
//
// Sicherheit: bypass-Auth (api/public), aber wir erzwingen den anon-Key
// im `apikey`-Header. Max. BATCH_LIMIT Löschungen pro Entität pro Lauf,
// um Vollscans/Sperren bei großen Tabellen zu vermeiden.
import { createFileRoute } from "@tanstack/react-router";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { checkCronAuth } from "@/lib/cron-auth.server";

const BATCH_LIMIT = 1000;

// entity → (tabelle, datums-spalte)
const ENTITY_MAP: Record<string, { table: string; column: string }> = {
  leads:           { table: "leads",            column: "created_at" }, // wird übersprungen falls Tabelle fehlt
  calls:           { table: "call_sessions",    column: "created_at" },
  messages:        { table: "email_messages",   column: "created_at" },
  tasks:           { table: "tasks",            column: "created_at" },
  audit_logs:      { table: "audit_logs",       column: "created_at" },
  call_recordings: { table: "call_recordings",  column: "created_at" },
  transcripts:     { table: "call_transcripts", column: "created_at" },
};

export const Route = createFileRoute("/api/public/hooks/dsgvo-retention")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        // Auth: nur CRON_SECRET (x-cron-key) oder service-role bearer.
        // Der publishable/anon-Key ist Teil des Browser-Bundles und darf
        // hier nicht akzeptiert werden (würde destruktive Löschungen für
        // jeden Besucher der Website ermöglichen).
        const cronDeny = checkCronAuth(request);
        if (cronDeny) return cronDeny;


        const db = supabaseAdmin as any;
        const startedAt = new Date().toISOString();
        const results: Array<{
          organization_id: string; entity: string; table: string;
          deleted: number; cutoff: string; status: "ok" | "skipped" | "error"; error?: string;
        }> = [];

        const { data: policies, error: polErr } = await db
          .from("dsgvo_retention_policies")
          .select("organization_id, entity, retention_days, auto_delete")
          .eq("auto_delete", true);

        if (polErr) {
          return new Response(JSON.stringify({ error: polErr.message }), {
            status: 500, headers: { "Content-Type": "application/json" },
          });
        }

        for (const p of (policies ?? []) as Array<{ organization_id: string; entity: string; retention_days: number }>) {
          const map = ENTITY_MAP[p.entity];
          if (!map) {
            results.push({ organization_id: p.organization_id, entity: p.entity, table: "—", deleted: 0, cutoff: "", status: "skipped", error: "no mapping" });
            continue;
          }
          const cutoff = new Date(Date.now() - p.retention_days * 24 * 60 * 60 * 1000).toISOString();

          // Erst IDs der Kandidaten ziehen (mit BATCH_LIMIT), dann gezielt löschen.
          const { data: rows, error: selErr } = await db
            .from(map.table)
            .select("id")
            .eq("organization_id", p.organization_id)
            .lt(map.column, cutoff)
            .limit(BATCH_LIMIT);

          if (selErr) {
            results.push({
              organization_id: p.organization_id, entity: p.entity, table: map.table,
              deleted: 0, cutoff, status: "error",
              error: selErr.message.includes("does not exist") ? `table ${map.table} not available` : selErr.message,
            });
            continue;
          }
          const ids = (rows ?? []).map((r: any) => r.id);
          if (ids.length === 0) {
            results.push({ organization_id: p.organization_id, entity: p.entity, table: map.table, deleted: 0, cutoff, status: "ok" });
            continue;
          }

          const { error: delErr } = await db.from(map.table).delete().in("id", ids);
          if (delErr) {
            results.push({ organization_id: p.organization_id, entity: p.entity, table: map.table, deleted: 0, cutoff, status: "error", error: delErr.message });
            continue;
          }

          results.push({ organization_id: p.organization_id, entity: p.entity, table: map.table, deleted: ids.length, cutoff, status: "ok" });

          // Audit
          await db.from("audit_logs").insert({
            organization_id: p.organization_id,
            actor_user_id: null,
            action: "dsgvo.retention.auto_delete",
            entity_type: map.table,
            new_values: { entity: p.entity, deleted: ids.length, cutoff, retention_days: p.retention_days, batch_limit: BATCH_LIMIT },
          });
        }

        const total = results.reduce((sum, r) => sum + r.deleted, 0);
        return new Response(JSON.stringify({
          ok: true,
          started_at: startedAt,
          finished_at: new Date().toISOString(),
          policies: policies?.length ?? 0,
          total_deleted: total,
          results,
        }, null, 2), { headers: { "Content-Type": "application/json" } });
      },
    },
  },
});
