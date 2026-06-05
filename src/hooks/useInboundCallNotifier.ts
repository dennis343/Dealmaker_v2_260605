// Subscribes to public.telephony_calls realtime for the current organization
// and notifies the user about inbound calls (ringing/answered).
//
// In addition to the toast we auto-open the matching lead card on first
// "ringing" event so the user immediately sees who's on the line — works on
// desktop and on Android/iOS as long as the PWA is in the foreground.
// True background push (app closed, phone locked) is delivered via Web Push
// from the telephony webhook; see usePushSubscription + sw.js.
//
// If the webhook could not match the caller (case_id is null), we try to
// resolve it client-side via phone-format variants + last-9-digit suffix and
// patch the telephony_calls row so the historical record stays correct.
import { useEffect, useRef } from "react";
import { useLocation, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { toast } from "sonner";
import { phoneVariants, phoneSuffix } from "@/lib/phone-match";
import { getNotificationPrefs } from "@/lib/notification-prefs.functions";
import { usePushSubscription } from "@/hooks/usePushSubscription";

async function resolveCaseByPhone(orgId: string, phone: string | null | undefined) {
  if (!phone) return { caseId: null as string | null, contactId: null as string | null };
  const variants = phoneVariants(phone);
  let contact: { id: string } | null = null;
  if (variants.length) {
    const { data } = await supabase.from("contacts")
      .select("id")
      .eq("organization_id", orgId)
      .in("normalized_phone", variants)
      .is("deleted_at", null)
      .limit(1)
      .maybeSingle();
    contact = data ?? null;
  }
  if (!contact) {
    const suffix = phoneSuffix(phone, 9);
    if (suffix.length >= 7) {
      const { data } = await supabase.from("contacts")
        .select("id")
        .eq("organization_id", orgId)
        .ilike("normalized_phone", `%${suffix}`)
        .is("deleted_at", null)
        .limit(1)
        .maybeSingle();
      contact = data ?? null;
    }
  }
  if (!contact) return { caseId: null, contactId: null };
  const { data: deal } = await supabase.from("deals")
    .select("id")
    .eq("organization_id", orgId)
    .eq("contact_id", contact.id)
    .is("deleted_at", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return { caseId: deal?.id ?? null, contactId: contact.id };
}

export function useInboundCallNotifier() {
  const { membership, user } = useAuth();
  const orgId = membership?.organization_id;
  const navigate = useNavigate();
  const location = useLocation();
  const locRef = useRef(location);
  locRef.current = location;
  const seenRef = useRef<Set<string>>(new Set());
  const openedRef = useRef<Set<string>>(new Set());

  // Per-user preferences (auto-open + push). Default: both ON.
  const fetchPrefs = useServerFn(getNotificationPrefs);
  const { data: prefs } = useQuery({
    queryKey: ["notification-prefs", user?.id ?? null],
    queryFn: () => fetchPrefs(),
    enabled: !!user?.id,
    staleTime: 60_000,
  });
  const autoOpen = prefs?.autoOpenInbound ?? true;
  const pushEnabled = prefs?.pushEnabled ?? true;
  const autoOpenRef = useRef(autoOpen);
  autoOpenRef.current = autoOpen;

  // Register service worker + subscribe to Web Push when the user opted in.
  usePushSubscription(!!user?.id && pushEnabled);

  // SW → page message: when a notification was clicked we navigate here.
  useEffect(() => {
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
    const onMsg = (e: MessageEvent) => {
      const data: any = e.data;
      if (data?.type === "navigate" && typeof data.url === "string") {
        try {
          const url = new URL(data.url, window.location.origin);
          navigate({ to: url.pathname + url.search });
        } catch { /* ignore */ }
      }
    };
    navigator.serviceWorker.addEventListener("message", onMsg);
    return () => navigator.serviceWorker.removeEventListener("message", onMsg);
  }, [navigate]);

  useEffect(() => {
    if (!orgId || !user?.id) return;

    const openLead = (caseId: string, callId: string) => {
      if (openedRef.current.has(callId)) return;
      openedRef.current.add(callId);
      const current = locRef.current.pathname ?? "";
      if (current.includes(`/leads/${caseId}`)) return;
      if (!autoOpenRef.current) return;
      navigate({ to: "/leads/$id", params: { id: caseId } });
    };

    const handle = async (row: any) => {
      if (!row || row.organization_id !== orgId) return;
      if (row.direction !== "inbound") return;
      const status = String(row.status ?? "");
      if (!["ringing", "answered"].includes(status)) return;
      if (row.user_id && row.user_id !== user.id) return;

      const key = `${row.id}:${status}`;
      if (seenRef.current.has(key)) return;
      seenRef.current.add(key);

      const from = row.from_number ?? "Unbekannt";
      let caseId: string | null = row.case_id ?? null;
      let contactId: string | null = row.contact_id ?? null;

      if (!caseId && row.from_number) {
        const resolved = await resolveCaseByPhone(orgId, row.from_number);
        caseId = resolved.caseId;
        contactId = resolved.contactId;
        if (caseId || contactId) {
          await supabase.from("telephony_calls")
            .update({
              case_id: caseId ?? undefined,
              contact_id: contactId ?? undefined,
            })
            .eq("id", row.id);
        }
      }

      const headline = status === "ringing"
        ? `📞 Eingehender Anruf · ${from}`
        : `🟢 Gespräch verbunden · ${from}`;
      const description = caseId
        ? "Kontakt erkannt — Karte wird geöffnet"
        : "Anruf konnte keinem Kontakt zugeordnet werden";

      toast(headline, {
        description,
        duration: 12000,
        action: caseId
          ? { label: "Lead öffnen", onClick: () => navigate({ to: "/leads/$id", params: { id: caseId! } }) }
          : undefined,
      });

      if (caseId && status === "ringing") openLead(caseId, row.id);
    };

    const ch = supabase
      .channel(`inbound-calls-${orgId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "telephony_calls", filter: `organization_id=eq.${orgId}` },
        (p) => handle(p.new),
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "telephony_calls", filter: `organization_id=eq.${orgId}` },
        (p) => handle(p.new),
      )
      .subscribe();

    return () => {
      supabase.removeChannel(ch);
    };
  }, [orgId, user?.id, navigate]);
}
