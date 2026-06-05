// Cron-Endpoint: verarbeitet fällige scheduled_automation_jobs.
import { checkCronAuth } from "@/lib/cron-auth.server";
// Authentifizierung: Supabase anon-Key im "apikey"-Header (pg_cron-Standard).
import { createFileRoute } from "@tanstack/react-router";
import { processDueScheduledJobs } from "@/lib/automation-runner.server";

export const Route = createFileRoute("/api/public/hooks/process-scheduled-automations")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authErr = checkCronAuth(request);
        if (authErr) return authErr;
        try {
          const result = await processDueScheduledJobs(50);
          return Response.json({ ok: true, ...result });
        } catch (e: any) {
          console.error("[process-scheduled-automations]", e);
          return Response.json({ ok: false, error: String(e?.message ?? e) }, { status: 500 });
        }
      },
    },
  },
});
