// Telephony-Healthcheck: aggregierte Statusabfrage für den Admin-Bereich.
// Liefert Provider-Status, Webhook-Aktivität & Erreichbarkeit, sowie
// Codec-/ALG-Checkliste für SIP-Troubleshooting (Placetel u. a.).
import { createServerFn } from "@tanstack/react-start";
import { requirePermission } from "@/integrations/supabase/permission-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { getTrustedOrigin } from "@/lib/safe-origin.server";

const requireOrgAdmin = requirePermission("manage_system_settings");

export const getTelephonyHealthcheck = createServerFn({ method: "POST" })
  .middleware([requireOrgAdmin])
  .handler(async ({ context }) => {
    const orgId = (context as any).organizationId as string;

    const { data: cfg } = await supabaseAdmin
      .from("telephony_integrations")
      .select(
        "id, provider, is_active, api_base_url, default_caller_id, default_from_number, last_test_at, last_test_ok, last_test_message, webhook_last_event_at, webhook_last_error, capabilities, provider_mode, central_from_enabled, central_from_number",
      )
      .eq("organization_id", orgId)
      .maybeSingle();

    // Event-Statistik (letzte 24h / 7d)
    const now = new Date();
    const since24h = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
    const since7d = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();

    const [{ count: events24h }, { count: events7d }, { count: errors24h }] = await Promise.all([
      supabaseAdmin
        .from("telephony_call_events" as any)
        .select("id", { count: "exact", head: true })
        .eq("organization_id", orgId)
        .gte("occurred_at", since24h),
      supabaseAdmin
        .from("telephony_call_events" as any)
        .select("id", { count: "exact", head: true })
        .eq("organization_id", orgId)
        .gte("occurred_at", since7d),
      supabaseAdmin
        .from("telephony_call_events" as any)
        .select("id", { count: "exact", head: true })
        .eq("organization_id", orgId)
        .gte("occurred_at", since24h)
        .gte("status_code", 400),
    ]);

    // Webhook-Erreichbarkeit: HEAD/POST gegen den eigenen öffentlichen Endpoint.
    // Wir senden absichtlich KEIN gültiges Token — wir erwarten 401/4xx als
    // Beweis, dass der Endpoint live ist und Authentifizierung erzwingt.
    let webhookReachable: boolean | null = null;
    let webhookProbeStatus: number | null = null;
    let webhookProbeUrl: string | null = null;
    let webhookProbeError: string | null = null;
    if (cfg) {
      try {
        const origin = (() => { try { return getTrustedOrigin(); } catch { return null; } })();
        if (origin) {
          webhookProbeUrl = `${origin}/api/public/telephony/${orgId}/webhook`;
          const ctrl = new AbortController();
          const t = setTimeout(() => ctrl.abort(), 5_000);
          try {
            const r = await fetch(webhookProbeUrl, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ healthcheck: true }),
              signal: ctrl.signal,
            });
            webhookProbeStatus = r.status;
            // Endpoint live = jede Antwort < 500 (auch 401/403 ist „live & verteidigt").
            webhookReachable = r.status > 0 && r.status < 500;
          } finally {
            clearTimeout(t);
          }
        }
      } catch (e: any) {
        webhookProbeError = e?.message ?? "fetch_failed";
        webhookReachable = false;
      }
    }

    // Codec/ALG/NAT-Checkliste (statisch, deckt typische Placetel-SIP-Probleme ab)
    const checklist = [
      {
        key: "alg",
        label: "SIP-ALG am Router deaktivieren",
        detail: "Viele Consumer-Router (FritzBox, Speedport, Unifi USG, pfSense) verändern SIP-Header und brechen Registrierung/Audio. SIP-ALG muss am Router/Firewall AUS sein.",
      },
      {
        key: "udp_ports",
        label: "RTP-UDP-Ports 10000–20000 ausgehend offen",
        detail: "Placetel/Twilio nutzen UDP für Sprache. Eingehende UDP-Antworten müssen die Firewall passieren — keine UDP-Blockregeln gegen den Provider-Range setzen.",
      },
      {
        key: "tls_sip",
        label: "SIP über TLS (5061) oder SRTP, wenn möglich",
        detail: "Reines UDP/5060 ist anfällig für ISP-Manipulation. TLS+SRTP umgeht die meisten ALG/Carrier-Probleme.",
      },
      {
        key: "codec_g711a",
        label: "Codec G.711a (alaw) als Primary",
        detail: "G.711a ist in DACH am stabilsten. G.722 nur als sekundärer Codec, Opus optional. G.729 vermeiden, wenn Lizenz unklar.",
      },
      {
        key: "stun",
        label: "STUN / Symmetric NAT prüfen",
        detail: "Bei symmetrischem NAT (Mobilfunk, Carrier-Grade NAT) keine Verbindung. Test: https://www.starleaf.com/connectivity-test/ oder providerseitig STUN aktivieren.",
      },
      {
        key: "qos",
        label: "QoS / DSCP für Sprachpakete",
        detail: "Sprachpakete (UDP/RTP) sollten DSCP EF (46) markiert sein, damit Router/Switche sie priorisieren. Sonst Aussetzer bei paralleler Last (Videocalls, Backup).",
      },
      {
        key: "dns_split",
        label: "DNS-Split-Horizon vermeiden",
        detail: "Internes DNS darf api.placetel.de / sip.placetel.de nicht auf private IPs umlenken (sonst SSRF-Schutz schlägt zu).",
      },
      {
        key: "mtu",
        label: "MTU/Path-MTU-Discovery prüfen",
        detail: "VPN-Tunnels mit MTU < 1500 zerstören SIP-INVITE-Pakete. MTU 1500/PMTUD aktivieren oder TCP-Transport für SIP-Signaling nutzen.",
      },
    ];

    return {
      configured: !!cfg,
      provider: cfg?.provider ?? null,
      is_active: !!cfg?.is_active,
      provider_mode: cfg?.provider_mode ?? null,
      api_base_url: cfg?.api_base_url ?? null,
      default_caller_id: cfg?.default_caller_id ?? null,
      default_from_number: cfg?.default_from_number ?? null,
      capabilities: cfg?.capabilities ?? null,
      central_from_enabled: !!cfg?.central_from_enabled,
      central_from_number: cfg?.central_from_number ?? null,
      last_test_at: cfg?.last_test_at ?? null,
      last_test_ok: cfg?.last_test_ok ?? null,
      last_test_message: cfg?.last_test_message ?? null,
      webhook_last_event_at: cfg?.webhook_last_event_at ?? null,
      webhook_last_error: cfg?.webhook_last_error ?? null,
      webhook_reachable: webhookReachable,
      webhook_probe_status: webhookProbeStatus,
      webhook_probe_url: webhookProbeUrl,
      webhook_probe_error: webhookProbeError,
      events_24h: events24h ?? 0,
      events_7d: events7d ?? 0,
      errors_24h: errors24h ?? 0,
      checklist,
      generated_at: new Date().toISOString(),
    };
  });
