import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState, useMemo, useEffect, useRef, lazy, Suspense } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

import { ScoreBadge } from "@/components/ScoreBadge";
import { CallDialog } from "@/components/CallDialog";
import { Phone, PhoneOff, ChevronLeft, SkipForward, Pause, Play, X, Radio, PhoneForwarded, Loader2 } from "lucide-react";
import { consumeDialerQueue, type DialerQueue } from "@/lib/dialer-queue";
import { getOrgCentralFromNumber, hangupTelephonyCall, initiateTelephonyCall } from "@/lib/telephony-api.functions";
import { showTelephonyCallError } from "@/lib/telephony-error-toast";
import { useCentralFrom } from "@/lib/use-central-from";
import { useActiveCall } from "@/lib/active-call";
import { toast } from "sonner";
import { ModuleExplainer } from "@/components/ModuleExplainer";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
// Default-Tab "Anrufen" bleibt eager; sekundäre Tabs werden lazy geladen,
// damit Bundle-Cost erst beim Tab-Wechsel anfällt.
const CampaignsTab = lazy(() =>
  import("@/components/outreach/CampaignsTab").then((m) => ({ default: m.CampaignsTab })),
);
const OverviewTab = lazy(() =>
  import("@/components/outreach/OverviewTab").then((m) => ({ default: m.OverviewTab })),
);
const ReportingTab = lazy(() =>
  import("@/components/outreach/ReportingTab").then((m) => ({ default: m.ReportingTab })),
);
import { CallOutcomePicker } from "@/components/outreach/CallOutcomePicker";

export const Route = createFileRoute("/_authenticated/power-dialer")({ component: OutreachPage });

function OutreachPage() {
  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-6xl">
      <div className="mb-4">
        <h1 className="font-serif text-2xl sm:text-3xl">Power Dialer</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Anrufen, KI-Kampagnen und Manager-Übersicht — menschliche Anrufe, KI-Voice-Agent und Live-Coach in einem Modul.
        </p>
      </div>
      <Tabs defaultValue="dial" className="space-y-4">
        <TabsList className="w-full justify-start overflow-x-auto sm:w-auto sm:inline-flex">
          <TabsTrigger value="dial">Anrufen</TabsTrigger>
          <TabsTrigger value="campaigns">Kampagnen</TabsTrigger>
          <TabsTrigger value="overview">Übersicht</TabsTrigger>
          <TabsTrigger value="reporting">Reporting</TabsTrigger>
        </TabsList>
        <TabsContent value="dial"><PowerDialer /></TabsContent>
        <TabsContent value="campaigns">
          <Suspense fallback={<div className="p-6 text-sm text-muted-foreground">Lade Kampagnen…</div>}>
            <CampaignsTab />
          </Suspense>
        </TabsContent>
        <TabsContent value="overview">
          <Suspense fallback={<div className="p-6 text-sm text-muted-foreground">Lade Übersicht…</div>}>
            <OverviewTab />
          </Suspense>
        </TabsContent>
        <TabsContent value="reporting">
          <Suspense fallback={<div className="p-6 text-sm text-muted-foreground">Lade Reporting…</div>}>
            <ReportingTab />
          </Suspense>
        </TabsContent>
      </Tabs>
    </div>
  );
}

function PowerDialer() {
  const { membership } = useAuth();
  const { startCall, updateActive, endCall } = useActiveCall();
  const orgId = membership?.organization_id;
  const nav = useNavigate();
  const qc = useQueryClient();
  const [idx, setIdx] = useState(0);
  const [auto, setAuto] = useState(false);
  const [autoBetween, setAutoBetween] = useState(10);
  const [phase, setPhase] = useState<"idle" | "calling" | "between">("idle");
  const [remaining, setRemaining] = useState(0);
  const [betweenPaused, setBetweenPaused] = useState(false);
  const [adhoc, setAdhoc] = useState<DialerQueue | null>(null);
  const [stageFilter, setStageFilter] = useState<string>("__all__");

  // Live telephony state
  const [activeCall, setActiveCall] = useState<any | null>(null);
  const [resultOpen, setResultOpen] = useState(false);
  const [prefillDurationMin, setPrefillDurationMin] = useState<number | undefined>();
  const [prefillNote, setPrefillNote] = useState<string | undefined>();
  const [outcomeOpen, setOutcomeOpen] = useState(false);
  const [outcomeCtx, setOutcomeCtx] = useState<{ telephonyCallId: string | null; dealId: string | null; contactRowId: string | null; phoneNumber: string | null }>({ telephonyCallId: null, dealId: null, contactRowId: null, phoneNumber: null });

  // Telephony integration availability
  const { data: telCfg } = useQuery({
    queryKey: ["telephony-cfg", orgId],
    enabled: !!orgId,
    queryFn: async () => (await supabase.from("telephony_integrations").select("id, provider, is_active").eq("organization_id", orgId!).maybeSingle()).data,
  });
  const hasApi = !!telCfg?.is_active;

  const initiateCall = useServerFn(initiateTelephonyCall);
  const hangupCall = useServerFn(hangupTelephonyCall);
  const [hangingUp, setHangingUp] = useState(false);
  const fetchCentral = useServerFn(getOrgCentralFromNumber);
  const { data: central } = useQuery({
    queryKey: ["org-central-from", orgId],
    enabled: !!orgId,
    queryFn: () => fetchCentral(),
    staleTime: 60 * 1000,
  });
  const centralAvailable = !!central?.available;
  const [useCentral, setUseCentral] = useCentralFrom();
  const willUseCentral = centralAvailable && useCentral;

  const { data: stages } = useQuery({
    queryKey: ["pipeline-stages", orgId],
    enabled: !!orgId,
    queryFn: async () => (await supabase.from("pipeline_stages").select("id,name,color").eq("organization_id", orgId!).order("position")).data ?? [],
  });

  // Pick up an ad-hoc queue once on mount (from Pipeline / Leads selection)
  useEffect(() => {
    const q = consumeDialerQueue();
    if (q) {
      setAdhoc(q);
      toast.info(`Power-Dialer-Sitzung übernommen: ${q.source}`);
    }
  }, []);

  // Realtime: invalidate queue when team-mates change campaign contacts or deal status
  useEffect(() => {
    if (!orgId) return;
    let pending = false;
    const flush = () => {
      if (pending) return;
      pending = true;
      setTimeout(() => {
        qc.invalidateQueries({ queryKey: ["power-dialer-queue"] });
        qc.invalidateQueries({ queryKey: ["outreach-contacts-report"] });
        pending = false;
      }, 400);
    };
    const channel = supabase
      .channel(`power-dialer-${orgId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "outreach_campaign_contacts" }, flush)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "deals", filter: `organization_id=eq.${orgId}` }, flush)
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [orgId, qc]);

  const { data: queue, isLoading } = useQuery({
    queryKey: ["power-dialer-queue", orgId, adhoc?.createdAt, stageFilter],
    enabled: !!orgId,
    queryFn: async () => {
      let query = supabase.from("deals")
        .select("id, title, lead_score, lead_score_label, debt_amount, debt_country, occasion, urgency_level, free_text, call_attempt_count, reached_count, contact_id, organization_id, stage_id, contacts(id, full_name, first_name, last_name, email, phone)")
        .eq("organization_id", orgId!)
        .is("deleted_at", null);
      if (adhoc?.ids?.length) {
        query = query.in("id", adhoc.ids);
      } else {
        query = query.eq("status", "open").order("lead_score", { ascending: false }).limit(200);
        if (stageFilter !== "__all__") query = query.eq("stage_id", stageFilter);
      }
      const { data, error } = await query;
      if (error) throw error;
      const rows = (data ?? []).filter((d: any) => d.contacts?.phone);
      if (adhoc?.ids?.length) {
        const map = new Map(rows.map((r: any) => [r.id, r]));
        return adhoc.ids.map((id) => map.get(id)).filter(Boolean) as any[];
      }
      return rows;
    },
  });

  const current = useMemo(() => queue?.[idx] ?? null, [queue, idx]);
  const total = queue?.length ?? 0;

  const next = () => { if (idx < total - 1) setIdx(idx + 1); else { setAuto(false); setPhase("idle"); toast.success("Sitzung abgeschlossen"); } };
  const prev = () => { if (idx > 0) setIdx(idx - 1); };

  // Subscribe to active telephony_call updates (status: ringing/answered/ended)
  useEffect(() => {
    if (!activeCall?.id) return;
    const ch = supabase.channel(`tel-call-${activeCall.id}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "telephony_calls", filter: `id=eq.${activeCall.id}` },
        (payload) => {
          const row: any = payload.new;
          setActiveCall(row);
          if (row.status === "ended" || row.status === "failed" || row.status === "no_answer") {
            // Compute duration in minutes (fallback from answered_at..ended_at)
            let durMin: number | undefined;
            if (row.duration_seconds) durMin = Math.max(1, Math.round(row.duration_seconds / 60));
            else if (row.answered_at && row.ended_at) {
              const s = (new Date(row.ended_at).getTime() - new Date(row.answered_at).getTime()) / 1000;
              if (s > 0) durMin = Math.max(1, Math.round(s / 60));
            }
            setPrefillDurationMin(durMin);
            const meta = [
              row.provider_call_id ? `Call-ID: ${row.provider_call_id}` : null,
              row.answered_at ? `Start: ${new Date(row.answered_at).toLocaleTimeString("de-DE")}` : null,
              row.ended_at ? `Ende: ${new Date(row.ended_at).toLocaleTimeString("de-DE")}` : null,
              row.hangup_cause ? `Auflegeursache: ${row.hangup_cause}` : null,
              row.hangup_by ? `Aufgelegt von: ${row.hangup_by}` : null,
            ].filter(Boolean).join(" · ");
            setPrefillNote(meta || undefined);
            setResultOpen(true);
            // Move state machine into between-phase if auto running
            if (auto && phase === "calling") {
              setPhase("between");
              setRemaining(autoBetween);
              setBetweenPaused(true); // wait for user to finish result entry
            } else {
              setPhase("idle");
            }
          }
        })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [activeCall?.id, auto, phase, autoBetween]);

  async function startApiCall(deal: any) {
    if (!deal?.contacts?.phone) return;
    const normalizedPhone = deal.contacts.phone.replace(/[^\d+]/g, "");
    startCall({
      phone: normalizedPhone,
      caseId: deal.id,
      contactId: deal.contact_id,
      callActivityId: null,
      telephonyCallId: null,
      callType: "opening",
      scriptId: null,
    });
    if (!hasApi) {
      // Fallback: tel: link
      window.location.href = `tel:${normalizedPhone}`;
      return;
    }
    try {
      setPhase("calling");
      setActiveCall({ id: null, status: "initiating" });
      const meta = adhoc?.meta?.[deal.id];
      const res: any = await initiateCall({ data: {
        case_id: deal.id,
        contact_id: deal.contact_id,
        to_number: deal.contacts.phone,
        use_central_from: willUseCentral,
        contact_row_id: meta?.contactRowId ?? null,
        campaign_id: meta?.campaignId ?? null,
      } });
      if (res?.telephony_call) {
        setActiveCall(res.telephony_call);
        if (!res.ok) {
          endCall();
          showTelephonyCallError(res);
        } else {
          updateActive({ telephonyCallId: res.telephony_call.id });
          toast.success("Anruf wird über die Telefonanlage aufgebaut");
        }
      } else {
        showTelephonyCallError(res, "Anruf fehlgeschlagen");
        endCall();
        setPhase("idle"); setActiveCall(null);
      }
    } catch (e: any) {
      toast.error(e?.message ?? "Telefonie-Fehler");
      endCall();
      setPhase("idle"); setActiveCall(null);
    }
  }

  // Auto-dialer state machine: start call → wait for ended → between countdown → next
  const tickRef = useRef<number | null>(null);
  useEffect(() => {
    if (!auto || !current) { if (tickRef.current) { window.clearInterval(tickRef.current); tickRef.current = null; } return; }
    if (phase === "idle") {
      startApiCall(current);
      return;
    }
    if (phase === "between" && betweenPaused) {
      if (tickRef.current) { window.clearInterval(tickRef.current); tickRef.current = null; }
      return;
    }
    if (phase === "between") {
      tickRef.current = window.setInterval(() => {
        setRemaining((r) => {
          if (r <= 1) {
            window.clearInterval(tickRef.current!); tickRef.current = null;
            setPhase("idle");
            setActiveCall(null);
            if (idx < total - 1) setIdx(idx + 1);
            else { setAuto(false); toast.success("Sitzung abgeschlossen"); }
            return 0;
          }
          return r - 1;
        });
      }, 1000);
    }
    return () => { if (tickRef.current) { window.clearInterval(tickRef.current); tickRef.current = null; } };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto, phase, current, idx, total, autoBetween, betweenPaused]);

  // Reset phase when manually switching leads
  useEffect(() => { setPhase("idle"); setRemaining(0); setBetweenPaused(false); setActiveCall(null); }, [idx]);

  const stopAdhoc = () => {
    setAdhoc(null);
    setIdx(0);
    setAuto(false);
    setPhase("idle");
    qc.invalidateQueries({ queryKey: ["power-dialer-queue"] });
  };

  // When user closes the CallDialog (notes/duration), open the Outcome picker
  // so the rep classifies the call (termin_gebucht, mailbox, …) — this drives
  // outreach campaign retry scheduling and KI-Übergaben.
  function handleResultDialogChange(o: boolean) {
    setResultOpen(o);
    if (!o) {
      const tcId = activeCall?.id ?? null;
      const dlId = current?.id ?? null;
      const crId = (current && adhoc?.meta?.[current.id]?.contactRowId) ?? null;
      setPrefillDurationMin(undefined);
      setPrefillNote(undefined);
      if (tcId || dlId) {
        setOutcomeCtx({ telephonyCallId: tcId, dealId: dlId, contactRowId: crId, phoneNumber: current?.contacts?.phone ?? null });
        setOutcomeOpen(true);
      } else if (auto && phase === "between") {
        setBetweenPaused(false);
      }
    }
  }


  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div>
          <p className="text-sm text-muted-foreground">
            {adhoc
              ? <>Sitzung: <strong>{adhoc.source}</strong> · {total} Leads in der Warteschlange</>
              : <>Priorisierte Anrufliste · sortiert nach Score · {total} offene Leads mit Telefon</>}
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {!adhoc && (
            <Select value={stageFilter} onValueChange={setStageFilter}>
              <SelectTrigger className="h-9 w-[240px]"><SelectValue placeholder="Phase wählen" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="__all__">Alle Phasen (offen)</SelectItem>
                {stages?.map((s: any) => (
                  <SelectItem key={s.id} value={s.id}>
                    <span className="inline-flex items-center gap-2"><span className="h-2 w-2 rounded-full" style={{ background: s.color }} />{s.name}</span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          {adhoc && (
            <Button variant="ghost" size="sm" onClick={stopAdhoc}>
              <X className="h-4 w-4 mr-1" /> Andere Liste wählen
            </Button>
          )}
          <Button variant={auto ? "destructive" : "default"} onClick={() => setAuto(!auto)} disabled={!current}>
            {auto ? <><Pause className="h-4 w-4 mr-2" />Auto-Modus pausieren</> : <><Play className="h-4 w-4 mr-2" />Auto-Sitzung starten</>}
          </Button>
        </div>
      </div>

      <ModuleExplainer
        intro="Der Power Dialer arbeitet eine priorisierte Anrufliste sequenziell ab — sortiert nach Lead-Score und Phase. Du wählst nicht mehr selbst, das System legt vor, du sprichst, dokumentierst per Klick das Ergebnis, und der nächste Lead startet automatisch nach kurzem Nacharbeit-Countdown."
        benefits={[
          "Bis zu 3× mehr Gespräche pro Stunde durch automatische Reihenfolge & Auto-Wahl",
          "Höchster Score zuerst — keine Zeit mit kalten Leads verschwenden",
          "Ergebnis-Dialog erzwingt saubere Dokumentation: Status, Notiz, Folgeaufgabe",
          "Bei API-Telefonie: Call-ID, Dauer und Aufnahme werden automatisch zugeordnet",
        ]}
        sections={[
          {
            title: "Steuerung",
            items: [
              { label: "Phase wählen", description: 'Engerer Fokus, z. B. nur „Erstkontakt vergeblich".' },
              { label: "Auto-Modus", description: "Startet nach Auflegen automatisch den nächsten Call." },
              { label: "Nacharbeit-Countdown", description: "Sekunden zwischen den Calls für Notizen." },
              { label: "Skip / Pause", description: "Lead überspringen oder Sitzung anhalten." },
            ],
          },
          {
            title: "Mögliche Ergebnisse je Call",
            items: [
              { label: "Termin gebucht", description: "Direkt in Calendly/Kalender, Lead rückt eine Phase weiter.", tone: "good" },
              { label: "Rückruf vereinbart", description: "Aufgabe mit Datum/Uhrzeit wird automatisch erstellt." },
              { label: "Nicht erreicht", description: "Verlauf zählt Versuche, sortiert sich neu ein." },
              { label: "Falsche Nummer / DSGVO-Widerspruch", description: "Lead wird aus dem Dialer entfernt.", tone: "warn" },
              { label: "Kein Bedarf / Lost", description: "Phase auf Verloren, Begründung Pflicht.", tone: "bad" },
            ],
          },
        ]}
      />

      <Card className="p-4 flex items-center gap-6 flex-wrap text-sm bg-muted/30">
        <div className="flex items-center gap-2">
          <Label className="text-xs">Nacharbeit-Countdown (s)</Label>
          <Input type="number" min={0} max={120} value={autoBetween} onChange={(e) => setAutoBetween(Number(e.target.value) || 10)} className="w-20 h-8" />
        </div>
        <div className="text-xs text-muted-foreground flex-1 min-w-[240px]">
          {hasApi
            ? <>Anrufe werden automatisch über <strong>{telCfg?.provider}</strong> ausgelöst. Call-ID, Start- &amp; Endzeit sowie Dauer werden per Webhook übernommen — der Ergebnis-Dialog öffnet sich nach Auflegen automatisch.</>
            : <>Keine API-Telefonie aktiv — Anrufe werden per <code>tel:</code>-Link gestartet. Aktiviere die Telefonie unter <strong>Administration → Telefonie</strong>, um Call-IDs und Dauer automatisch zu übernehmen.</>}
        </div>
        {centralAvailable && hasApi && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => { setUseCentral((v: boolean) => !v); toast.message(useCentral ? "Eigene Nummer aktiv" : `Zentrale Nummer aktiv (${central?.label ?? central?.number})`); }}
              className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs transition-colors ${useCentral ? "border-primary text-primary bg-primary/10" : "border-border text-muted-foreground hover:bg-accent"}`}
              title={useCentral ? `Ausgehend über zentrale Nummer (${central?.label ?? central?.number}). Klicken zum Zurückschalten.` : "Bei Bedarf auf zentrale Org-Nummer umschalten"}
            >
              <PhoneForwarded className="h-3.5 w-3.5" />
              {useCentral ? `Zentral: ${central?.label ?? central?.number}` : "Zentrale Nummer nutzen"}
            </button>
          </div>
        )}
      </Card>

      {(activeCall || (auto && phase === "between")) && current && (
        <Card className={`p-4 border-2 ${activeCall && activeCall.status !== "ended" && activeCall.status !== "failed" ? "border-primary bg-primary/5" : betweenPaused ? "border-amber-500 bg-amber-500/5" : "border-muted"}`}>
          <div className="flex items-center justify-between gap-4 flex-wrap">
            <div className="text-sm space-y-1">
              {activeCall ? (
                <>
                  <div className="flex items-center gap-2">
                    <Radio className={`h-4 w-4 ${activeCall.status === "ringing" || activeCall.status === "initiating" ? "animate-pulse text-primary" : ""}`} />
                    <strong>Status: {activeCall.status}</strong>
                    {activeCall.provider_call_id && <span className="text-xs text-muted-foreground">· Call-ID {activeCall.provider_call_id}</span>}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {activeCall.answered_at && <>Angenommen {new Date(activeCall.answered_at).toLocaleTimeString("de-DE")} </>}
                    {activeCall.ended_at && <>· Ende {new Date(activeCall.ended_at).toLocaleTimeString("de-DE")} </>}
                    {activeCall.duration_seconds && <>· Dauer {activeCall.duration_seconds}s</>}
                  </div>
                </>
              ) : betweenPaused ? (
                <>⏸ Nacharbeit läuft – Auto-Dialer wartet, bis Du den Ergebnis-Dialog schließt.</>
              ) : (
                <>⏱ Nächster Anruf in {remaining}s …</>
              )}
            </div>
            <div className="flex items-center gap-3">
              {activeCall && activeCall.id && activeCall.status !== "ended" && activeCall.status !== "failed" && activeCall.status !== "no_answer" && (
                <Button
                  size="sm"
                  variant="destructive"
                  className="gap-1.5"
                  disabled={hangingUp}
                  onClick={async () => {
                    setHangingUp(true);
                    try {
                      const res: any = await hangupCall({ data: { telephony_call_id: activeCall.id, reason: "user_hangup_dialer" } });
                      if (res?.terminated_remotely) toast.success(`Anruf bei ${res.provider} beendet`);
                      else toast.message(res?.message ?? "Bitte am Endgerät auflegen.");
                    } catch (e: any) {
                      toast.error(e?.message ?? "Auflegen fehlgeschlagen");
                    } finally {
                      setHangingUp(false);
                    }
                  }}
                  title="Anruf an der Telefonanlage beenden"
                >
                  {hangingUp ? <Loader2 className="h-4 w-4 animate-spin" /> : <PhoneOff className="h-4 w-4" />} Auflegen
                </Button>
              )}
              {auto && phase === "between" && !activeCall && (
                <>
                  <div className="font-mono text-2xl tabular-nums">{remaining}s</div>
                  {betweenPaused ? (
                    <Button size="sm" onClick={() => setBetweenPaused(false)}>
                      <Play className="h-4 w-4 mr-1" /> Fortsetzen
                    </Button>
                  ) : (
                    <Button size="sm" variant="outline" onClick={() => setBetweenPaused(true)}>
                      <Pause className="h-4 w-4 mr-1" /> Pause
                    </Button>
                  )}
                  <Button size="sm" variant="ghost" onClick={() => { setRemaining(0); setBetweenPaused(false); }}>
                    <SkipForward className="h-4 w-4 mr-1" /> Sofort weiter
                  </Button>
                </>
              )}
            </div>
          </div>
        </Card>
      )}

      {isLoading && <Card className="p-10 text-center text-muted-foreground">Wird geladen …</Card>}
      {!isLoading && total === 0 && (
        <Card className="p-10 text-center text-muted-foreground">
          {adhoc ? "Keine anrufbaren Leads in dieser Auswahl." : "Keine offenen Leads mit Telefonnummer."}
        </Card>
      )}

      {current && (
        <>
          <Card className="p-6 space-y-4">
            <div className="flex items-start justify-between gap-4 flex-wrap">
              <div className="min-w-0">
                <div className="text-xs uppercase tracking-wider text-muted-foreground">
                  Lead {idx + 1} / {total}
                </div>
                <Link to="/leads/$id" params={{ id: current.id }} className="block mt-1 hover:underline">
                  <h2 className="font-serif text-2xl">{current.title || current.contacts?.full_name || "—"}</h2>
                </Link>
                <div className="text-sm text-muted-foreground mt-1 flex items-center gap-2 flex-wrap">
                  Score <span className="font-mono text-foreground">{current.lead_score}</span>
                  <ScoreBadge value={current.lead_score} />
                  {current.urgency_level && <Badge variant="outline" className="text-xs">{current.urgency_level}</Badge>}
                  <span>· {current.call_attempt_count ?? 0} Versuche · {current.reached_count ?? 0} erreicht</span>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Button onClick={() => startApiCall(current)} size="lg" className="gap-2" disabled={phase === "calling"}>
                  <Phone className="h-5 w-5" /> {hasApi ? "Anrufen" : current.contacts?.phone}
                </Button>
                <CallDialog
                  caseId={current.id}
                  contactId={current.contact_id}
                  organizationId={current.organization_id}
                  trigger={<Button variant="outline" size="lg">Ergebnis erfassen</Button>}
                />
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-3 text-sm">
              <div><span className="text-muted-foreground">E-Mail:</span> {current.contacts?.email ?? "—"}</div>
              <div><span className="text-muted-foreground">Land/Schulden:</span> {current.debt_country ?? "—"} · {current.debt_amount ? `${Number(current.debt_amount).toLocaleString("de-DE")} €` : "—"}</div>
              <div className="sm:col-span-2"><span className="text-muted-foreground">Anlass:</span> {current.occasion ?? "—"}</div>
              {current.free_text && (
                <div className="sm:col-span-2 mt-2 p-3 bg-muted/40 rounded-md whitespace-pre-wrap text-foreground/80">
                  {current.free_text}
                </div>
              )}
            </div>
          </Card>

          <div className="flex items-center justify-between">
            <Button variant="outline" onClick={prev} disabled={idx === 0}>
              <ChevronLeft className="h-4 w-4 mr-2" /> Zurück
            </Button>
            <Button variant="ghost" onClick={() => { qc.invalidateQueries({ queryKey: ["power-dialer-queue"] }); setIdx(0); }}>
              Liste neu laden
            </Button>
            <Button onClick={next} disabled={idx >= total - 1}>
              Nächster <SkipForward className="h-4 w-4 ml-2" />
            </Button>
          </div>
        </>
      )}

      {current && (
        <CallDialog
          caseId={current.id}
          contactId={current.contact_id}
          organizationId={current.organization_id}
          open={resultOpen}
          onOpenChange={handleResultDialogChange}
          initialDurationMinutes={prefillDurationMin}
          initialNote={prefillNote}
        />
      )}

      {orgId && (
        <CallOutcomePicker
          open={outcomeOpen}
          onOpenChange={(o) => {
            setOutcomeOpen(o);
            if (!o && auto && phase === "between") setBetweenPaused(false);
          }}
          telephonyCallId={outcomeCtx.telephonyCallId}
          dealId={outcomeCtx.dealId}
          contactRowId={outcomeCtx.contactRowId}
          phoneNumber={outcomeCtx.phoneNumber}
          organizationId={orgId}
          onSaved={() => {
            qc.invalidateQueries({ queryKey: ["due-outreach-card"] });
            qc.invalidateQueries({ queryKey: ["outreach-outcomes-today"] });
          }}
        />
      )}
    </div>
  );
}
