// Öffentlicher ALTCHA-Challenge-Endpoint. Bewusst unter /api/public/* damit
// auch unauthentifizierte Flows (z.B. Passwort vergessen) die Challenge holen
// können. Liefert nur eine PoW-Challenge, keinerlei PII.
import { createFileRoute } from "@tanstack/react-router";
import { issueAltchaChallenge } from "@/lib/altcha.server";

export const Route = createFileRoute("/api/public/altcha-challenge")({
  server: {
    handlers: {
      GET: async () => {
        try {
          const challenge = await issueAltchaChallenge();
          return new Response(JSON.stringify(challenge), {
            status: 200,
            headers: {
              "Content-Type": "application/json",
              "Cache-Control": "no-store",
            },
          });
        } catch (err) {
          console.error("[altcha-challenge] failed", err);
          return new Response(JSON.stringify({ error: "challenge_failed" }), {
            status: 500,
            headers: { "Content-Type": "application/json" },
          });
        }
      },
    },
  },
});
