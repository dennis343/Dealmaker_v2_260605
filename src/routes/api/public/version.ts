import { createFileRoute } from "@tanstack/react-router";
import { APP_VERSION } from "@/lib/version";

// Returns the version of the currently DEPLOYED frontend bundle (server-side).
// Used by the in-app update banner to verify that a new version is actually
// live (i.e. the user has clicked "Publish") before prompting users to reload.
// Without this gate, the banner would appear as soon as a new app_versions
// row is inserted — even before the publish step — leaving "Jetzt aktualisieren"
// effectively non-functional until the deploy completes.
export const Route = createFileRoute("/api/public/version")({
  server: {
    handlers: {
      GET: async () =>
        new Response(JSON.stringify({ version: APP_VERSION }), {
          status: 200,
          headers: {
            "content-type": "application/json",
            "cache-control": "no-store, max-age=0",
          },
        }),
    },
  },
});
