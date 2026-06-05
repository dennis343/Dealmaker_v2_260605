import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { encryptSecret } from "@/lib/mail-crypto.server";
import { z } from "zod";

const Schema = z.object({
  imap_password: z.string().min(1).max(500).optional(),
  smtp_password: z.string().min(1).max(500).optional(),
});

export const saveMailCredentials = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => Schema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    const { data: m, error: mErr } = await supabase
      .from("organization_members")
      .select("organization_id")
      .eq("user_id", userId)
      .eq("status", "active")
      .maybeSingle();
    if (mErr) throw new Error(mErr.message);
    if (!m?.organization_id) throw new Error("Keine aktive Organisation");

    const patch: {
      user_id: string;
      organization_id: string;
      imap_password_encrypted?: string;
      imap_password_enc_version?: number;
      smtp_password_encrypted?: string;
      smtp_password_enc_version?: number;
    } = { user_id: userId, organization_id: m.organization_id };
    if (data.imap_password) {
      patch.imap_password_encrypted = await encryptSecret(data.imap_password);
      patch.imap_password_enc_version = 1;
    }
    if (data.smtp_password) {
      patch.smtp_password_encrypted = await encryptSecret(data.smtp_password);
      patch.smtp_password_enc_version = 1;
    }

    const { error } = await supabase
      .from("user_connections")
      .upsert(patch, { onConflict: "user_id,organization_id" });
    if (error) throw new Error(error.message);
    return { ok: true };
  });
