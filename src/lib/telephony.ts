import { supabase } from "@/integrations/supabase/client";

export type TelephonyConfig = {
  provider: "tel" | "sipgate" | "placetel" | "twilio" | "custom";
  // Custom URL template, supports {{number}} and {{number_e164}}
  url_template?: string | null;
};

const DEFAULT: TelephonyConfig = { provider: "tel" };

export function buildCallUrl(cfg: TelephonyConfig | null | undefined, phone: string) {
  const c = cfg ?? DEFAULT;
  const e164 = phone.replace(/[^\d+]/g, "");
  const numEncoded = encodeURIComponent(e164);
  switch (c.provider) {
    case "sipgate":
      // sipgate desktop / mobile click-to-dial
      return `sipgate:${e164}`;
    case "placetel":
      // Placetel Desktop / CTI client registriert das callto:-Protokoll.
      // Optional kann ein eigenes URL-Template (z. B. HTTPS-Click-Dial-API) hinterlegt werden.
      return c.url_template
        ? c.url_template.replace(/\{\{number_e164\}\}/g, e164).replace(/\{\{number\}\}/g, numEncoded)
        : `callto:${e164}`;
    case "twilio":
      // Twilio Frontline / Flex deep link – placeholder URL template
      return c.url_template
        ? c.url_template.replace(/\{\{number_e164\}\}/g, e164).replace(/\{\{number\}\}/g, numEncoded)
        : `tel:${e164}`;
    case "custom":
      return c.url_template
        ? c.url_template.replace(/\{\{number_e164\}\}/g, e164).replace(/\{\{number\}\}/g, numEncoded)
        : `tel:${e164}`;
    case "tel":
    default:
      return `tel:${e164}`;
  }
}

export async function loadTelephonyConfig(orgId: string): Promise<TelephonyConfig> {
  const { data } = await supabase
    .from("settings")
    .select("value")
    .eq("organization_id", orgId)
    .eq("key", "telephony")
    .maybeSingle();
  return ((data?.value as any) ?? DEFAULT) as TelephonyConfig;
}

export async function saveTelephonyConfig(orgId: string, cfg: TelephonyConfig) {
  const { data: existing } = await supabase
    .from("settings")
    .select("id")
    .eq("organization_id", orgId)
    .eq("key", "telephony")
    .maybeSingle();
  if (existing) {
    return supabase.from("settings").update({ value: cfg as any }).eq("id", existing.id);
  }
  return supabase.from("settings").insert({ organization_id: orgId, key: "telephony", value: cfg as any });
}
