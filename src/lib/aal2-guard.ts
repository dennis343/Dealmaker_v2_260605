// I-1 — Serverseitiges AAL2-Gate.
//
// Erzwingt für sensible Server-Functions, dass eine MFA-Step-up-Session
// vorliegt (Supabase JWT `aal === "aal2"`), wenn der Nutzer einen
// verifizierten TOTP-Faktor enrollt hat. Ohne dieses Gate könnte ein
// Angreifer mit gültigem Passwort eigene Requests gegen privilegierte
// Server-Fns bauen, obwohl die UI nach dem Passwort-Login eine MFA-Abfrage
// zeigt.
//
// Trigger-Logik:
//  - claims.aal === "aal2"  → durchlassen
//  - sonst Faktoren laden (user-scoped Supabase-Client kommt aus
//    requireSupabaseAuth-Context)
//  - mind. ein `verified` TOTP-Faktor vorhanden → `Error("MFA_REQUIRED_AAL2")`
//    Der globale Client-Middleware-Wrapper (siehe mfa-redirect-middleware.ts)
//    fängt diese Fehler-Message ab und schickt den Browser zur
//    /auth/mfa-challenge-Route.
//  - kein Faktor enrollt → durchlassen (Self-Service-Enroll bleibt möglich)
import { createMiddleware } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const MFA_REQUIRED_MARKER = "MFA_REQUIRED_AAL2";

export const requireAal2 = createMiddleware({ type: "function" })
  .middleware([requireSupabaseAuth])
  .server(async ({ next, context }) => {
    const claims = context.claims as Record<string, unknown> | undefined;
    const aal = typeof claims?.aal === "string" ? (claims.aal as string) : null;
    if (aal === "aal2") return next();

    try {
      const { data, error } = await context.supabase.auth.mfa.listFactors();
      if (error) {
        // Nicht hart blocken — sonst sperren wir uns bei transienten
        // Auth-Fehlern aus. Logging genügt.
        console.warn("[aal2-guard] listFactors failed", { message: error.message });
        return next();
      }
      const verified = data?.totp?.find((f) => f.status === "verified")
        ?? data?.all?.find((f) => f.factor_type === "totp" && f.status === "verified");
      if (verified) {
        throw new Error(MFA_REQUIRED_MARKER);
      }
    } catch (err) {
      if (err instanceof Error && err.message === MFA_REQUIRED_MARKER) throw err;
      console.warn("[aal2-guard] mfa lookup threw", {
        message: err instanceof Error ? err.message : String(err),
      });
    }
    return next();
  });
