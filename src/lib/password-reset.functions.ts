// Passwort-Reset mit ALTCHA-Schutz. Verifiziert die PoW-Solution serverseitig
// und triggert dann den Supabase-Recovery-Mail-Flow per Admin-Client.
// So vermeiden wir Mail-Bombing über das öffentliche Formular.
//
// I-2 (Welle 8): `redirectTo` wird NICHT mehr vom Client akzeptiert,
// sondern serverseitig aus dem vertrauenswürdigen Origin (gleiche
// Allowlist wie OAuth-Callbacks) abgeleitet. So kann ein Angreifer keinen
// fremden Redirect in die Reset-Mail einschleusen, selbst wenn die
// Supabase-Redirect-Allowlist umgangen werden sollte.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { verifyAltchaPayload } from "@/lib/altcha.server";
import { getTrustedOrigin } from "@/lib/safe-origin.server";

const Schema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  altcha: z.string().min(10).max(4096),
});

export const requestPasswordResetWithAltcha = createServerFn({ method: "POST" })
  .inputValidator((d: z.input<typeof Schema>) => Schema.parse(d))
  .handler(async ({ data }) => {
    const ok = await verifyAltchaPayload(data.altcha);
    if (!ok) {
      // Generisch antworten — kein Hint, ob die Mail existiert.
      return { ok: false as const, reason: "captcha" as const };
    }

    const redirectTo = `${getTrustedOrigin()}/auth/reset-password`;

    const { error } = await supabaseAdmin.auth.resetPasswordForEmail(data.email, {
      redirectTo,
    });

    // Auch bei Fehler nicht leaken, ob die Adresse existiert — log only.
    if (error) {
      console.warn("[password-reset] supabase error", { message: error.message });
    }
    return { ok: true as const };
  });
