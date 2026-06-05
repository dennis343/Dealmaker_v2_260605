import { toast } from "sonner";

/**
 * Sprechende Fehler-Toasts für Telefonie-API-Aufrufe.
 * Pro `code` eigene Beschreibung mit Endpoint + Statuscode + empfohlene Aktion.
 */
export function showTelephonyCallError(res: any, fallbackMessage = "Anruf konnte nicht gestartet werden") {
  const code: string | undefined = res?.code;
  const message: string = res?.message || fallbackMessage;
  const status: number | undefined = res?.status;
  const endpoint: string | undefined = res?.debug?.endpoint
    ? `${res.debug.method ?? "POST"} ${res.debug.endpoint}${typeof status === "number" ? ` → ${status}` : ""}`
    : undefined;
  const suggested: string | undefined = res?.debug?.suggestedAction;
  const openTelephony = {
    label: "Telefonie öffnen",
    onClick: () => window.location.assign("/admin/telephony"),
  };

  const describe = (headline: string, fallbackDesc: string) => {
    toast.error(headline, {
      description: [endpoint, suggested ?? fallbackDesc].filter(Boolean).join(" · "),
      duration: 12000,
      action: openTelephony,
    });
  };

  switch (code) {
    case "placetel_unauthorized":
    case "provider_unauthorized":
      return describe(
        "Placetel-Token ungültig (401)",
        "API-Token in der Telefonie-Konfiguration neu eintragen.",
      );
    case "placetel_endpoint_not_found":
    case "provider_error_404":
      return describe(
        "Placetel-Endpoint nicht gefunden (404)",
        "Basis-URL prüfen (z. B. https://api.placetel.de/v2).",
      );
    case "placetel_sip_uid_missing":
      return describe(
        "SIP-User fehlt für ausgehende Anrufe",
        "Standard-SIP-User (sipuid) in der Telefonie-Konfiguration hinterlegen.",
      );
    case "provider_bad_request":
      return describe("Placetel weist Request ab (400)", message);
    case "provider_forbidden":
      return describe(
        "Placetel verweigert Zugriff (403)",
        "Token-Rechte oder Org-Berechtigung beim Provider prüfen.",
      );
    default:
      if (code?.startsWith("provider_server_error_")) {
        return describe(
          "Placetel-Serverfehler",
          "Provider-Status prüfen und in 1–2 Minuten erneut versuchen.",
        );
      }
      toast.error(message, {
        description: [endpoint, suggested].filter(Boolean).join(" · ") || undefined,
        duration: 8000,
      });
  }
}
