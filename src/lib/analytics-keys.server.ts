// Helper: load + decrypt analytics_api_keys for an org/platform.
// All callers must use this — never read key_value_encrypted directly.
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { decryptSecret } from "@/lib/mail-crypto.server";

export type KeyMap = Record<string, string>;

export async function loadAnalyticsKeys(orgId: string, platform: string): Promise<KeyMap> {
  const { data } = await supabaseAdmin
    .from("analytics_api_keys")
    .select("key_name, key_value_encrypted")
    .eq("organization_id", orgId)
    .eq("platform", platform)
    .eq("active", true);
  const m: KeyMap = {};
  for (const r of (data ?? []) as Array<{ key_name: string; key_value_encrypted: string | null }>) {
    if (!r.key_value_encrypted) continue;
    const v = await decryptSecret(r.key_value_encrypted);
    if (v) m[r.key_name] = v;
  }
  return m;
}

/** Find the org whose webhook secret_token (encrypted) matches the given plaintext token. */
export async function findOrgByWebhookSecret(token: string): Promise<string | null> {
  if (!token) return null;
  const { data } = await supabaseAdmin
    .from("analytics_api_keys")
    .select("organization_id, key_value_encrypted")
    .eq("platform", "webhook")
    .eq("key_name", "secret_token")
    .eq("active", true);
  for (const r of (data ?? []) as Array<{ organization_id: string; key_value_encrypted: string | null }>) {
    if (!r.key_value_encrypted) continue;
    const v = await decryptSecret(r.key_value_encrypted);
    if (v && v === token) return r.organization_id;
  }
  return null;
}
