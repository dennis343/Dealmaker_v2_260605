import { supabase } from "@/integrations/supabase/client";

/**
 * Erzeugt sofort einen "In Bearbeitung"-Eintrag in call_activities, sobald
 * der Nutzer einen Anruf startet (CTI-Link, Power-Dialer, etc.).
 * So bleibt die Anrufhistorie eines Leads auch dann gefüllt, wenn der Nutzer
 * danach den Dialog nicht öffnet oder die Live-Call-Intelligence nicht nutzt.
 * Liefert die row-id zurück, damit sie später (Summary, Dauer, Ergebnis)
 * aktualisiert werden kann.
 */
export async function logCallStart(params: {
  organizationId: string;
  userId: string | null | undefined;
  caseId: string | null | undefined;
  contactId: string | null | undefined;
  phone: string;
  provider: string;
}): Promise<string | null> {
  if (!params.organizationId || !params.caseId) return null;
  try {
    const { data, error } = await supabase
      .from("call_activities")
      .insert({
        organization_id: params.organizationId,
        case_id: params.caseId,
        contact_id: params.contactId ?? null,
        user_id: params.userId ?? null,
        call_type: "opening",
        started_at: new Date().toISOString(),
        result_label: "Anruf gestartet",
        note: `Über ${prettyProvider(params.provider)} ausgelöst · ${params.phone}`,
      })
      .select("id")
      .single();
    if (error) {
      console.warn("logCallStart failed", error);
      return null;
    }
    // Optimistische Aktualisierung des deals-Zählers
    if (params.caseId) {
      const { data: c } = await supabase
        .from("deals")
        .select("call_attempt_count")
        .eq("id", params.caseId)
        .maybeSingle();
      await supabase
        .from("deals")
        .update({
          call_attempt_count: (c?.call_attempt_count ?? 0) + 1,
          last_contact_attempt_at: new Date().toISOString(),
        })
        .eq("id", params.caseId);
    }
    return data?.id ?? null;
  } catch (e) {
    console.warn("logCallStart threw", e);
    return null;
  }
}

function prettyProvider(p: string) {
  switch (p) {
    case "placetel": return "Placetel";
    case "sipgate": return "Sipgate";
    case "twilio": return "Twilio";
    case "custom": return "CTI";
    case "tel": return "Telefon";
    default: return p || "Telefonie";
  }
}
