// Cron-Endpoint: verarbeitet GA4 Event-Queue für alle Orgs.
import { createFileRoute } from "@tanstack/react-router";
import { checkCronAuth } from "@/lib/cron-auth.server";
import { processGa4EventQueueAll } from "@/lib/ga4-event-sender.server";

export const Route = createFileRoute("/api/public/hooks/process-ga4-events")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authErr = checkCronAuth(request);
        if (authErr) return authErr;
        try {
          const result = await processGa4EventQueueAll(25);
          return Response.json({ ok: true, ...result });
        } catch (e) {
          console.error("[process-ga4-events]", e);
          return Response.json({ ok: false, error: String((e as Error)?.message ?? e) }, { status: 500 });
        }
      },
    },
  },
});
