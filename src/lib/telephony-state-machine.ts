// Outreach-Statusmaschine für Telefonie-Calls.
// Pure-Functions, von Server-Function & Webhook geteilt.

export type CallState =
  | "initiated"
  | "awaiting_sip_accept"
  | "sip_accepted"
  | "outbound_dialing"
  | "connected"
  | "completed"
  | "failed";

export const CALL_STATE_ORDER: CallState[] = [
  "initiated",
  "awaiting_sip_accept",
  "sip_accepted",
  "outbound_dialing",
  "connected",
  "completed",
];

export const CALL_STATE_LABEL: Record<CallState, string> = {
  initiated: "Initiiert",
  awaiting_sip_accept: "Wartet auf Annahme",
  sip_accepted: "SIP angenommen",
  outbound_dialing: "Outbound wird aufgebaut",
  connected: "Verbunden",
  completed: "Beendet",
  failed: "Fehlgeschlagen",
};

export const CALL_STATE_DESCRIPTION: Record<CallState, string> = {
  initiated: "Anruf wurde über die API ausgelöst, Provider hat noch nicht reagiert.",
  awaiting_sip_accept: "Placetel klingelt auf der SIP-Nebenstelle des Agenten.",
  sip_accepted: "Agent hat abgehoben, ausgehender Call wird gleich gestartet.",
  outbound_dialing: "Placetel baut den Anruf zum Zielkontakt auf.",
  connected: "Beide Seiten sind verbunden.",
  completed: "Anruf wurde sauber beendet.",
  failed: "Anruf ist fehlgeschlagen — siehe Ursache.",
};

const TERMINAL: ReadonlySet<CallState> = new Set(["completed", "failed"]);

const RANK: Record<CallState, number> = Object.fromEntries(
  CALL_STATE_ORDER.map((s, i) => [s, i] as const),
) as Record<CallState, number>;
RANK.failed = -1; // failed kann jederzeit eintreten

export function isTerminal(s: CallState | string | null | undefined): boolean {
  return !!s && TERMINAL.has(s as CallState);
}

/**
 * Erlaubte Vorwärts-Transitions. Sonderfall: `failed` ist von jedem nicht-terminalen
 * State erlaubt. Rückwärts-Transitions werden geräuschlos verworfen, damit ein
 * verspäteter Webhook (z. B. „ringing") nicht einen bereits aufgebauten Call
 * zurückwirft.
 */
export function canTransition(from: CallState | string | null, to: CallState): boolean {
  if (!from) return true;
  if (to === "failed") return !TERMINAL.has(from as CallState);
  if (TERMINAL.has(from as CallState)) return false;
  const a = RANK[from as CallState] ?? 0;
  const b = RANK[to] ?? 0;
  return b > a;
}

export type WebhookEventInput = {
  /** Normalisierter Provider-Event-Typ in lowercase (z. B. "ringing", "callaccepted"). */
  eventType?: string | null;
  /** Bereits abgeleiteter Status aus dem Webhook (ringing/answered/ended/failed/no_answer). */
  status?: string | null;
  /** Richtung des Webhook-Events (inbound = SIP-Nebenstelle, outbound = Ziel). */
  direction?: "inbound" | "outbound" | null;
  /** Hangup-Ursache (für Mapping completed vs failed). */
  hangupCause?: string | null;
};

/**
 * Mappt einen normalisierten Webhook-Event auf den nächsten Outreach-State.
 * Für `null` keine Statusänderung.
 */
export function mapWebhookToState(input: WebhookEventInput): CallState | null {
  const ev = (input.eventType ?? "").toLowerCase();
  const st = (input.status ?? "").toLowerCase();
  const dir = input.direction;

  if (st === "ended" || ev.includes("hangup") || ev.includes("terminat") || ev.includes("complete")) {
    const cause = (input.hangupCause ?? "").toLowerCase();
    const failedCauses = ["busy", "no_answer", "noanswer", "rejected", "cancel", "failed", "unavailable", "congestion", "missed"];
    if (failedCauses.some((c) => cause.includes(c))) return "failed";
    return "completed";
  }

  if (st === "no_answer" || st === "failed") return "failed";

  // „bridged" / „in-call" = beide Seiten verbunden
  if (ev.includes("bridge") || ev.includes("in-call") || ev.includes("incall") || ev.includes("established")) {
    return "connected";
  }

  // Annahme: inbound (= SIP-Seite des Agenten)
  if (st === "answered" || ev.includes("accept") || ev.includes("answer")) {
    if (dir === "outbound") return "connected";
    return "sip_accepted";
  }

  if (st === "ringing" || ev.includes("ring") || ev.includes("dial") || ev.includes("outgoing") || ev.includes("incoming") || ev.includes("new")) {
    if (dir === "outbound") return "outbound_dialing";
    return "awaiting_sip_accept";
  }

  return null;
}

export function reasonForFailedStatus(status: number, providerCode?: string | null): string {
  if (providerCode === "placetel_unauthorized") return "Placetel-Token ungültig (401).";
  if (providerCode === "placetel_endpoint_not_found") return "Placetel-Endpunkt nicht erreichbar (404).";
  if (providerCode === "placetel_sip_uid_missing") return "Standard-SIP-User existiert nicht in /sip_users.";
  if (status === 401) return "API hat 401 Unauthorized zurückgegeben.";
  if (status === 403) return "API hat 403 Forbidden zurückgegeben.";
  if (status === 404) return "API-Endpoint oder Ressource nicht gefunden (404).";
  if (status >= 500) return `Provider-Serverfehler (${status}).`;
  if (status >= 400) return `Provider-Fehler (${status}).`;
  return `Fehler (${status}).`;
}
