import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { useState, useMemo, useCallback, memo } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ScoreBadge } from "@/components/ScoreBadge";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter, DialogDescription,
} from "@/components/ui/dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  PhoneCall, X, GripVertical, LayoutGrid, List, Settings2, Plus, Trash2, ArrowUp, ArrowDown,
  Trophy, XCircle, Clock, Flame, Phone, Mail, Euro, MapPin, Percent, Zap, Loader2,
} from "lucide-react";
import { setDialerQueue } from "@/lib/dialer-queue";
import { toast } from "sonner";
import { useServerFn } from "@tanstack/react-start";
import { executePhaseAutomations, listAutomationsForStages, bulkRunPhaseAutomation } from "@/lib/automations.functions";
import { ModuleExplainer } from "@/components/ModuleExplainer";
import {
  DndContext, DragOverlay, PointerSensor, useSensor, useSensors,
  useDraggable, useDroppable, type DragEndEvent, type DragStartEvent,
} from "@dnd-kit/core";
import { PipelineFilterBuilder, applyFilter, loadFilter, activeRuleCount, type FilterState } from "@/components/pipeline/PipelineFilterBuilder";

export const Route = createFileRoute("/_authenticated/pipeline")({ component: Pipeline });

type ViewMode = "kanban" | "list";

const STAGE_COLORS = [
  "#94a3b8", "#3b82f6", "#06b6d4", "#10b981", "#84cc16",
  "#eab308", "#f59e0b", "#f97316", "#ef4444", "#ec4899", "#a855f7",
];

function fmtMoney(v: any) {
  if (v == null || v === "") return "—";
  return `${Number(v).toLocaleString("de-DE", { maximumFractionDigits: 0 })} €`;
}
function fmtPct(v: any) {
  const n = Number(v ?? 0);
  // Show one decimal only when the value is not a whole number
  return Number.isInteger(n) ? `${n} %` : `${n.toLocaleString("de-DE", { maximumFractionDigits: 1 })} %`;
}
function daysSince(iso: string | null | undefined) {
  if (!iso) return null;
  return Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
}
function relTime(iso: string | null | undefined) {
  if (!iso) return null;
  const diff = new Date(iso).getTime() - Date.now();
  const abs = Math.abs(diff);
  const d = Math.round(abs / 86400000);
  if (d >= 1) return diff < 0 ? `vor ${d}d` : `in ${d}d`;
  const h = Math.round(abs / 3600000);
  return diff < 0 ? `vor ${h}h` : `in ${h}h`;
}
const URGENCY: Record<string, { label: string; cls: string }> = {
  low: { label: "niedrig", cls: "bg-slate-100 text-slate-600 border-slate-200" },
  medium: { label: "mittel", cls: "bg-blue-100 text-blue-700 border-blue-200" },
  high: { label: "hoch", cls: "bg-orange-100 text-orange-700 border-orange-200" },
  critical: { label: "kritisch", cls: "bg-red-100 text-red-700 border-red-200" },
};

function Pipeline() {
  const nav = useNavigate();
  const qc = useQueryClient();
  const { membership, user } = useAuth();
  const orgId = membership?.organization_id;
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [activeId, setActiveId] = useState<string | null>(null);
  const [view, setView] = useState<ViewMode>(() => (typeof localStorage !== "undefined" ? (localStorage.getItem("pipelineView") as ViewMode) : null) ?? "kanban");
  const [stagesOpen, setStagesOpen] = useState(false);
  const [bulkAutoOpen, setBulkAutoOpen] = useState(false);
  const [ownerFilter, setOwnerFilter] = useState<string>(() => {
    try { return localStorage.getItem("pipelineOwnerFilter") ?? "all"; } catch { return "all"; }
  });
  const [filter, setFilter] = useState<FilterState>(() => loadFilter());

  const setViewMode = (v: ViewMode) => { setView(v); try { localStorage.setItem("pipelineView", v); } catch {} };
  const setOwnerFilterPersist = (v: string) => { setOwnerFilter(v); try { localStorage.setItem("pipelineOwnerFilter", v); } catch {} };

  const { data: ownerOptions } = useQuery({
    queryKey: ["pipeline-owners", orgId],
    enabled: !!orgId,
    queryFn: async () => {
      const { data: rows } = await supabase
        .from("organization_members")
        .select("user_id")
        .eq("organization_id", orgId!)
        .eq("status", "active")
        .not("user_id", "is", null);
      const ids = (rows ?? []).map((r: any) => r.user_id).filter(Boolean);
      if (!ids.length) return [] as Array<{ id: string; label: string }>;
      const { data: profiles } = await supabase
        .from("profiles")
        .select("id, full_name, email")
        .in("id", ids);
      return (profiles ?? []).map((p: any) => ({ id: p.id, label: p.full_name || p.email || p.id.slice(0, 8) }));
    },
  });

  const { data, isLoading } = useQuery({
    queryKey: ["pipeline", orgId],
    enabled: !!orgId,
    queryFn: async () => {
      const [{ data: stages }, { data: deals }] = await Promise.all([
        supabase.from("pipeline_stages").select("*").eq("organization_id", orgId!).order("position"),
        supabase.from("deals")
          .select("id, title, lead_score, lead_score_label, debt_amount, debt_country, stage_id, urgency_level, next_action_at, last_contact_attempt_at, call_attempt_count, owner_id, created_at, contacts(full_name, phone, email)")
          .eq("organization_id", orgId!)
          .is("deleted_at", null)
          .order("lead_score", { ascending: false })
          .limit(500),
      ]);
      return { stages: stages ?? [], deals: deals ?? [] };
    },
  });

  const runAutomations = useServerFn(executePhaseAutomations);
  const moveMut = useMutation({
    mutationFn: async ({ dealId, stageId }: { dealId: string; stageId: string }) => {
      const { error } = await supabase.from("deals").update({ stage_id: stageId }).eq("id", dealId);
      if (error) throw error;
      // Fire-and-forget phase automations
      try {
        const res: any = await runAutomations({ data: { dealId, stageId } });
        const execs = res?.executions ?? [];
        const ok = execs.filter((e: any) => e.status === "completed" || e.status === "partial_success").length;
        const skipped = execs.filter((e: any) => e.status === "skipped").length;
        if (ok > 0 || skipped > 0) toast.success(`Phasen-Automation: ${ok} ausgeführt, ${skipped} übersprungen`);
      } catch (err) {
        console.error("automation_failed", err);
      }
    },
    onMutate: async ({ dealId, stageId }) => {
      await qc.cancelQueries({ queryKey: ["pipeline", orgId] });
      const prev = qc.getQueryData<any>(["pipeline", orgId]);
      qc.setQueryData(["pipeline", orgId], (old: any) => {
        if (!old) return old;
        return { ...old, deals: old.deals.map((d: any) => d.id === dealId ? { ...d, stage_id: stageId } : d) };
      });
      return { prev };
    },
    onError: (e: any, _v, ctx) => { qc.setQueryData(["pipeline", orgId], ctx?.prev); toast.error(e?.message ?? "Verschieben fehlgeschlagen"); },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["pipeline", orgId] }); qc.invalidateQueries({ queryKey: ["timeline"] }); },
  });

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  const toggle = useCallback((id: string) => {
    setSelected((prev) => {
      const s = new Set(prev);
      s.has(id) ? s.delete(id) : s.add(id);
      return s;
    });
  }, []);

  const startDialer = (ids: string[], source: string) => {
    const withPhone = (data?.deals ?? []).filter((d: any) => ids.includes(d.id) && d.contacts?.phone).map((d: any) => d.id);
    if (!withPhone.length) { toast.error("Keine Leads mit Telefonnummer"); return; }
    setDialerQueue({ source, ids: withPhone });
    nav({ to: "/power-dialer" });
  };

  const selectedArr = useMemo(() => Array.from(selected), [selected]);

  const filteredDeals = useMemo(() => {
    let deals = data?.deals ?? [];
    if (ownerFilter === "unassigned") deals = deals.filter((d: any) => !d.owner_id);
    else if (ownerFilter === "mine") deals = deals.filter((d: any) => d.owner_id === user?.id);
    else if (ownerFilter !== "all") deals = deals.filter((d: any) => d.owner_id === ownerFilter);
    return applyFilter(deals, filter);
  }, [data?.deals, ownerFilter, user?.id, filter]);

  const activeDeal = useMemo(() => filteredDeals.find((d: any) => d.id === activeId), [filteredDeals, activeId]);

  const stageStats = useMemo(() => {
    const map = new Map<string, { count: number; sum: number }>();
    for (const d of filteredDeals) {
      const k = d.stage_id ?? "—";
      const cur = map.get(k) ?? { count: 0, sum: 0 };
      cur.count++;
      cur.sum += Number(d.debt_amount ?? 0);
      map.set(k, cur);
    }
    return map;
  }, [filteredDeals]);

  const stageById = useMemo(
    () => Object.fromEntries((data?.stages ?? []).map((s: any) => [s.id, s])),
    [data?.stages],
  );

  if (isLoading) return <div className="p-8 text-muted-foreground">Wird geladen …</div>;

  const onDragStart = (e: DragStartEvent) => setActiveId(String(e.active.id));
  const onDragEnd = (e: DragEndEvent) => {
    setActiveId(null);
    const dealId = String(e.active.id);
    const overStage = e.over?.id ? String(e.over.id) : null;
    if (!overStage) return;
    const deal = data?.deals.find((d: any) => d.id === dealId);
    if (!deal || deal.stage_id === overStage) return;
    moveMut.mutate({ dealId, stageId: overStage });
  };

  return (
    <div className="p-4 lg:p-6 space-y-4">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h1 className="font-serif text-3xl">Pipeline</h1>
          <p className="text-sm text-muted-foreground mt-1">
            {view === "kanban"
              ? "Karten per Drag & Drop verschieben · anhaken & Power Dialer starten."
              : "Vertriebsliste mit allen relevanten Kennzahlen."}
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {selected.size > 0 && (
            <>
              <Badge variant="secondary">{selected.size} ausgewählt</Badge>
              <Button variant="ghost" size="sm" onClick={() => setSelected(new Set())}>
                <X className="h-4 w-4 mr-1" /> Leeren
              </Button>
              <Button size="sm" onClick={() => startDialer(selectedArr, `pipeline:${selected.size} Leads`)}>
                <PhoneCall className="h-4 w-4 mr-2" /> Power Dialer
              </Button>
              <Button size="sm" variant="outline" onClick={() => setBulkAutoOpen(true)}>
                <Zap className="h-4 w-4 mr-2" /> Automation
              </Button>
              <span className="h-6 w-px bg-border mx-1" />
            </>
          )}
          <Select value={ownerFilter} onValueChange={setOwnerFilterPersist}>
            <SelectTrigger className="h-7 w-[180px] text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Alle Inhaber</SelectItem>
              <SelectItem value="mine">Nur meine</SelectItem>
              <SelectItem value="unassigned">Nicht zugewiesen</SelectItem>
              {(ownerOptions ?? []).filter((o) => o.id !== user?.id).map((o) => (
                <SelectItem key={o.id} value={o.id}>{o.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <PipelineFilterBuilder
            state={filter}
            onChange={setFilter}
            stages={data?.stages ?? []}
            owners={ownerOptions ?? []}
          />
          <div className="inline-flex rounded-md border bg-background p-0.5">
            <Button size="sm" variant={view === "kanban" ? "default" : "ghost"} className="h-7 px-2.5" onClick={() => setViewMode("kanban")}>
              <LayoutGrid className="h-3.5 w-3.5 mr-1.5" /> Kanban
            </Button>
            <Button size="sm" variant={view === "list" ? "default" : "ghost"} className="h-7 px-2.5" onClick={() => setViewMode("list")}>
              <List className="h-3.5 w-3.5 mr-1.5" /> Liste
            </Button>
          </div>
          <Button size="sm" variant="outline" onClick={() => setStagesOpen(true)}>
            <Settings2 className="h-4 w-4 mr-1.5" /> Phasen verwalten
          </Button>
        </div>
      </div>

      <ModuleExplainer
        intro="Die Pipeline visualisiert deinen kompletten Vertriebsprozess von Erstkontakt bis Abschluss. Jede Karte ist ein Lead in einer Phase — per Drag & Drop verschiebst du sie weiter, mit einem Klick startest du Anrufe oder Termine. Phasen, Wahrscheinlichkeiten und Won/Lost-Marker passt du flexibel an."
        benefits={[
          "Sofortiger Überblick über offene Umsatzpotenziale je Phase",
          "Drag & Drop ohne Speichern — Status wird automatisch aktualisiert",
          "Mehrfachauswahl + Power Dialer: ganze Phasen in einer Session abtelefonieren",
          "Erwartungswert pro Spalte (Summe × Wahrscheinlichkeit) als Forecast-Hilfe",
        ]}
        sections={[
          {
            title: "Was du steuern kannst",
            items: [
              { label: "Phasen anlegen & sortieren", description: "Eigene Stufen mit Farbe, Position, Won/Lost-Flag." },
              { label: "Abschlusswahrscheinlichkeit", description: "0–100 % je Phase — fließt in den Forecast." },
              { label: "Kanban vs. Liste", description: "Visuell oder tabellarisch mit Filter & Export." },
              { label: "Bulk-Aktionen", description: "Mehrere Leads markieren → direkt anrufen." },
            ],
          },
        ]}
      />

      {view === "kanban" ? (
        <DndContext sensors={sensors} onDragStart={onDragStart} onDragEnd={onDragEnd}>
          <div className="flex gap-2 overflow-x-auto pb-4 -mx-2 px-2">
            {data?.stages.map((s: any) => {
              const items = filteredDeals.filter((d: any) => d.stage_id === s.id);
              const callable = items.filter((d: any) => d.contacts?.phone).length;
              const stats = stageStats.get(s.id) ?? { count: 0, sum: 0 };
              return (
                <StageColumn key={s.id} stage={s} count={items.length} sum={stats.sum}>
                  <div className="px-2 mb-2">
                    <Button size="sm" variant="outline" className="text-xs h-7 w-full" disabled={callable === 0}
                      onClick={() => startDialer(items.map((d: any) => d.id), `pipeline:${s.name}`)}>
                      <PhoneCall className="h-3 w-3 mr-1" /> Phase anrufen ({callable})
                    </Button>
                  </div>
                  <div className="space-y-2 px-2 pb-2 min-h-[80px]">
                    {items.map((d: any) => (
                      <DealCard key={d.id} deal={d} stageColor={s.color} checked={selected.has(d.id)} onToggle={() => toggle(d.id)} />
                    ))}
                    {items.length === 0 && (
                      <div className="text-xs text-muted-foreground/60 px-2 py-6 text-center border-2 border-dashed border-border rounded">
                        Keine Leads
                      </div>
                    )}
                  </div>
                </StageColumn>
              );
            })}
            {data?.stages.length === 0 && (
              <div className="text-sm text-muted-foreground p-8 border-2 border-dashed rounded">
                Noch keine Phasen angelegt. Klicke auf „Phasen verwalten".
              </div>
            )}
          </div>
          <DragOverlay>
            {activeDeal && <DealCard deal={activeDeal} stageColor={undefined} checked={false} onToggle={() => {}} dragging />}
          </DragOverlay>
        </DndContext>
      ) : (
        <ListView
          deals={filteredDeals}
          stages={data?.stages ?? []}
          selected={selected}
          onToggle={toggle}
          onToggleAll={(on) => setSelected(on ? new Set(filteredDeals.map((d: any) => d.id)) : new Set())}
          onMoveStage={(dealId, stageId) => moveMut.mutate({ dealId, stageId })}
        />
      )}

      {orgId && (
        <StagesManager open={stagesOpen} onOpenChange={setStagesOpen} orgId={orgId} stages={data?.stages ?? []} />
      )}

      <BulkAutomationDialog
        open={bulkAutoOpen}
        onOpenChange={setBulkAutoOpen}
        deals={(data?.deals ?? []).filter((d: any) => selected.has(d.id))}
        stageById={stageById as any}
        onDone={() => { setBulkAutoOpen(false); qc.invalidateQueries({ queryKey: ["pipeline", orgId] }); }}
      />
    </div>
  );
}

function StageColumn({ stage, count, sum, children }: { stage: any; count: number; sum: number; children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: stage.id });
  const color = stage.color || "#94a3b8";
  const prob = Number(stage.win_probability ?? 0);
  const expected = sum * (prob / 100);
  return (
    <div
      ref={setNodeRef}
      className={`min-w-[220px] w-[220px] flex-shrink-0 rounded-lg border bg-muted/20 transition ${isOver ? "ring-2 ring-primary/60 bg-primary/5" : ""}`}
    >
      <div className="px-2.5 pt-2.5 pb-2 border-b" style={{ borderTopWidth: 3, borderTopColor: color, borderTopStyle: "solid", borderTopLeftRadius: 8, borderTopRightRadius: 8 }}>
        <div className="flex items-center gap-1.5">
          <span className="font-medium text-xs truncate flex items-center gap-1 min-w-0" title={stage.name}>
            {stage.is_won_stage && <Trophy className="h-3 w-3 text-emerald-600 flex-shrink-0" />}
            {stage.is_lost_stage && <XCircle className="h-3 w-3 text-red-600 flex-shrink-0" />}
            <span className="truncate">{stage.name}</span>
          </span>
          <Badge variant="secondary" className="ml-auto text-[10px] h-4 px-1.5">{count}</Badge>
        </div>
        <div className="mt-1 flex items-baseline justify-between gap-2 text-[11px] font-mono">
          <span className="text-muted-foreground/80" title="Summe brutto">∑ {sum > 0 ? fmtMoney(sum) : "—"}</span>
          <span className="text-foreground font-semibold" title={`Erwartungswert (${fmtPct(prob)})`}>
            EW {fmtMoney(expected)}
          </span>
        </div>
        <div className="text-[10px] text-muted-foreground/70 mt-0.5">Wahrscheinlichkeit {fmtPct(prob)}</div>
      </div>
      <div className="pt-2">{children}</div>
    </div>
  );
}

function DealCardImpl({ deal, stageColor, checked, onToggle, dragging = false }: { deal: any; stageColor?: string; checked: boolean; onToggle: () => void; dragging?: boolean }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: deal.id });
  const days = daysSince(deal.created_at);
  const next = relTime(deal.next_action_at);
  const urg = URGENCY[deal.urgency_level ?? "medium"];
  const score = deal.lead_score ?? 0;
  const scoreColor = score >= 80 ? "bg-red-500" : score >= 50 ? "bg-orange-500" : score >= 25 ? "bg-amber-400" : "bg-slate-300";
  return (
    <Card
      ref={setNodeRef}
      className={`group p-0 text-sm transition border bg-card overflow-hidden ${checked ? "ring-2 ring-primary" : ""} ${isDragging || dragging ? "shadow-xl rotate-1 opacity-90" : "hover:shadow-md hover:-translate-y-0.5"}`}
    >
      <div className="flex">
        <div className={`w-1 flex-shrink-0 ${scoreColor}`} style={stageColor ? undefined : undefined} />
        <div className="flex-1 p-2.5 min-w-0">
          <div className="flex items-start gap-1.5">
            <button {...listeners} {...attributes} className="mt-0.5 cursor-grab active:cursor-grabbing text-muted-foreground/60 hover:text-foreground opacity-0 group-hover:opacity-100 transition" aria-label="Verschieben">
              <GripVertical className="h-3.5 w-3.5" />
            </button>
            <Checkbox checked={checked} onCheckedChange={onToggle} className="mt-0.5" />
            <Link
              to="/leads/$id"
              params={{ id: deal.id }}
              className="font-medium truncate flex-1 hover:underline"
              onClick={(e) => e.stopPropagation()}
            >
              {deal.title || deal.contacts?.full_name || "—"}
            </Link>
            {urg && (deal.urgency_level === "high" || deal.urgency_level === "critical") && (
              <Flame className={`h-3.5 w-3.5 flex-shrink-0 ${deal.urgency_level === "critical" ? "text-red-500" : "text-orange-500"}`} />
            )}
          </div>

          {deal.contacts?.full_name && deal.title && (
            <div className="text-[11px] text-muted-foreground truncate mt-0.5 ml-6">{deal.contacts.full_name}</div>
          )}

          <div className="flex items-center gap-1.5 mt-2 ml-6 flex-wrap">
            <ScoreBadge value={score} />
            <span className="text-[10px] font-mono text-muted-foreground">{score} Pkt</span>
            {deal.debt_country && (
              <span className="text-[10px] inline-flex items-center gap-0.5 text-muted-foreground">
                <MapPin className="h-2.5 w-2.5" />{deal.debt_country}
              </span>
            )}
          </div>

          {deal.debt_amount && (
            <div className="font-mono text-xs mt-1.5 ml-6 font-semibold">{fmtMoney(deal.debt_amount)}</div>
          )}

          <div className="flex items-center gap-2 mt-2 ml-6 text-[10px] text-muted-foreground">
            {deal.contacts?.phone ? (
              <span className="inline-flex items-center gap-0.5"><Phone className="h-2.5 w-2.5" />{deal.call_attempt_count ?? 0}</span>
            ) : (
              <span className="inline-flex items-center gap-0.5 text-muted-foreground/60"><Phone className="h-2.5 w-2.5 line-through" />—</span>
            )}
            {deal.contacts?.email && <Mail className="h-2.5 w-2.5" />}
            {next && (
              <span className={`inline-flex items-center gap-0.5 ml-auto ${new Date(deal.next_action_at).getTime() < Date.now() ? "text-red-600 font-medium" : ""}`}>
                <Clock className="h-2.5 w-2.5" />{next}
              </span>
            )}
            {!next && days != null && days > 14 && (
              <span className="ml-auto text-orange-600">{days}d alt</span>
            )}
          </div>
        </div>
      </div>
    </Card>
  );
}

// Memoize DealCard: re-render only wenn sich für die Karte sichtbare Felder ändern.
// onToggle ist stabil (useCallback in Pipeline), wird daher nicht verglichen.
const DealCard = memo(DealCardImpl, (a, b) => {
  if (a.checked !== b.checked || a.dragging !== b.dragging || a.stageColor !== b.stageColor) return false;
  const da = a.deal, db = b.deal;
  return (
    da.id === db.id &&
    da.stage_id === db.stage_id &&
    da.lead_score === db.lead_score &&
    da.urgency_level === db.urgency_level &&
    da.title === db.title &&
    da.debt_amount === db.debt_amount &&
    da.debt_country === db.debt_country &&
    da.call_attempt_count === db.call_attempt_count &&
    da.next_action_at === db.next_action_at &&
    da.created_at === db.created_at &&
    da.contacts?.full_name === db.contacts?.full_name &&
    da.contacts?.phone === db.contacts?.phone &&
    da.contacts?.email === db.contacts?.email
  );
});

function ListView({ deals, stages, selected, onToggle, onToggleAll, onMoveStage }: {
  deals: any[]; stages: any[]; selected: Set<string>; onToggle: (id: string) => void; onToggleAll: (on: boolean) => void; onMoveStage: (dealId: string, stageId: string) => void;
}) {
  const [sortKey, setSortKey] = useState<string>("lead_score");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const stageMap = useMemo(() => Object.fromEntries(stages.map((s) => [s.id, s])), [stages]);
  const dealsByStage = useMemo(() => {
    const m = new Map<string, any[]>();
    for (const s of stages) m.set(s.id, []);
    for (const d of deals) {
      const arr = m.get(d.stage_id);
      if (arr) arr.push(d);
    }
    return m;
  }, [deals, stages]);
  const sumByStage = useMemo(() => {
    const m = new Map<string, number>();
    for (const s of stages) {
      m.set(s.id, (dealsByStage.get(s.id) ?? []).reduce((a, d) => a + Number(d.debt_amount ?? 0), 0));
    }
    return m;
  }, [dealsByStage, stages]);

  const initialStage = stages.find((s) => (dealsByStage.get(s.id) ?? []).length > 0)?.id ?? stages[0]?.id;
  const [activeStage, setActiveStage] = useState<string | undefined>(initialStage);
  // Keep active tab valid if stages change
  const safeActive = activeStage && stages.some((s) => s.id === activeStage) ? activeStage : initialStage;

  const sortBy = (k: string) => { if (sortKey === k) setSortDir((d) => d === "asc" ? "desc" : "asc"); else { setSortKey(k); setSortDir("desc"); } };
  const sortDeals = (arr: any[]) => {
    const copy = [...arr];
    copy.sort((a, b) => {
      const av = a[sortKey] ?? a.contacts?.[sortKey] ?? null;
      const bv = b[sortKey] ?? b.contacts?.[sortKey] ?? null;
      if (av == null && bv == null) return 0;
      if (av == null) return 1;
      if (bv == null) return -1;
      const cmp = typeof av === "number" ? av - bv : String(av).localeCompare(String(bv));
      return sortDir === "asc" ? cmp : -cmp;
    });
    return copy;
  };
  const Th = ({ k, children, className = "" }: any) => (
    <th className={`text-left px-3 py-2 font-medium cursor-pointer select-none hover:text-foreground ${className}`} onClick={() => sortBy(k)}>
      <span className="inline-flex items-center gap-1">{children}{sortKey === k && (sortDir === "asc" ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />)}</span>
    </th>
  );

  if (!stages.length) {
    return <Card className="p-8 text-center text-sm text-muted-foreground">Noch keine Phasen angelegt.</Card>;
  }

  return (
    <Card className="overflow-hidden">
      <Tabs value={safeActive} onValueChange={setActiveStage}>
        <div className="border-b bg-muted/30 px-2 pt-2">
          <TabsList className="h-auto flex-wrap justify-start gap-1 bg-transparent p-0">
            {stages.map((s) => {
              const items = dealsByStage.get(s.id) ?? [];
              const isActive = safeActive === s.id;
              return (
                <TabsTrigger
                  key={s.id}
                  value={s.id}
                  className="h-8 px-2.5 gap-1.5 text-xs data-[state=active]:bg-background data-[state=active]:shadow-sm border border-transparent data-[state=active]:border-border rounded-md"
                  style={isActive ? { borderTopWidth: 2, borderTopColor: s.color || "#94a3b8" } : undefined}
                >
                  {s.is_won_stage && <Trophy className="h-3 w-3 text-emerald-600" />}
                  {s.is_lost_stage && <XCircle className="h-3 w-3 text-red-600" />}
                  <span className="h-2 w-2 rounded-full flex-shrink-0" style={{ background: s.color || "#94a3b8" }} />
                  <span className="font-medium">{s.name}</span>
                  <Badge variant="secondary" className="h-4 px-1.5 text-[10px] font-normal">{items.length}</Badge>
                </TabsTrigger>
              );
            })}
          </TabsList>
        </div>

        {stages.map((s) => {
          const items = sortDeals(dealsByStage.get(s.id) ?? []);
          const sum = sumByStage.get(s.id) ?? 0;
          const prob = Number(s.win_probability ?? 0);
          const expected = sum * (prob / 100);
          const allChecked = items.length > 0 && items.every((d) => selected.has(d.id));
          return (
            <TabsContent key={s.id} value={s.id} className="m-0">
              <div className="flex items-center justify-between gap-3 px-4 py-2 border-b bg-muted/10 text-xs flex-wrap">
                <div className="flex items-center gap-3">
                  <span className="text-muted-foreground">{items.length} Leads</span>
                  <span className="text-muted-foreground">∑ <span className="font-mono">{fmtMoney(sum)}</span></span>
                  <span className="font-medium">EW <span className="font-mono">{fmtMoney(expected)}</span></span>
                  <span className="text-muted-foreground inline-flex items-center gap-0.5">
                    <Percent className="h-3 w-3" />
                    Wahrscheinlichkeit {fmtPct(prob)}
                  </span>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-muted/40 text-xs uppercase text-muted-foreground">
                    <tr>
                      <th className="w-8 px-3 py-2"><Checkbox checked={allChecked} onCheckedChange={(v) => onToggleAll(!!v)} /></th>
                      <Th k="title">Lead</Th>
                      <Th k="lead_score">Score</Th>
                      <Th k="debt_amount" className="text-right">Schulden</Th>
                      <Th k="debt_country">Land</Th>
                      <Th k="urgency_level">Dringlichkeit</Th>
                      <Th k="call_attempt_count" className="text-center">Versuche</Th>
                      <Th k="next_action_at">Nächste Aktion</Th>
                      <Th k="last_contact_attempt_at">Letzter Kontakt</Th>
                      <th className="text-left px-3 py-2 font-medium">Phase verschieben</th>
                      <th className="w-10" />
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((d) => {
                      const next = relTime(d.next_action_at);
                      const last = relTime(d.last_contact_attempt_at);
                      const urg = URGENCY[d.urgency_level ?? "medium"];
                      return (
                        <tr key={d.id} className="border-t hover:bg-muted/30">
                          <td className="px-3 py-2"><Checkbox checked={selected.has(d.id)} onCheckedChange={() => onToggle(d.id)} /></td>
                          <td className="px-3 py-2 min-w-[200px]">
                            <Link to="/leads/$id" params={{ id: d.id }} className="font-medium hover:underline">
                              {d.title || d.contacts?.full_name || "—"}
                            </Link>
                            {d.title && d.contacts?.full_name && (
                              <div className="text-xs text-muted-foreground">{d.contacts.full_name}</div>
                            )}
                            <div className="flex items-center gap-2 text-[10px] text-muted-foreground mt-0.5">
                              {d.contacts?.phone && <span className="inline-flex items-center gap-0.5"><Phone className="h-2.5 w-2.5" />{d.contacts.phone}</span>}
                              {d.contacts?.email && <span className="inline-flex items-center gap-0.5 truncate max-w-[180px]"><Mail className="h-2.5 w-2.5" />{d.contacts.email}</span>}
                            </div>
                          </td>
                          <td className="px-3 py-2"><div className="flex items-center gap-1.5"><ScoreBadge value={d.lead_score ?? 0} /><span className="text-xs font-mono text-muted-foreground">{d.lead_score ?? 0}</span></div></td>
                          <td className="px-3 py-2 text-right font-mono">{d.debt_amount ? fmtMoney(d.debt_amount) : "—"}</td>
                          <td className="px-3 py-2"><Badge variant="outline" className="text-[10px]">{d.debt_country ?? "—"}</Badge></td>
                          <td className="px-3 py-2">
                            <Badge variant="outline" className={`text-[10px] ${urg?.cls}`}>{urg?.label ?? d.urgency_level ?? "—"}</Badge>
                          </td>
                          <td className="px-3 py-2 text-center">{d.call_attempt_count ?? 0}</td>
                          <td className={`px-3 py-2 text-xs ${d.next_action_at && new Date(d.next_action_at).getTime() < Date.now() ? "text-red-600 font-medium" : "text-muted-foreground"}`}>{next ?? "—"}</td>
                          <td className="px-3 py-2 text-xs text-muted-foreground">{last ?? "—"}</td>
                          <td className="px-3 py-2 min-w-[160px]">
                            <Select value={d.stage_id ?? undefined} onValueChange={(v) => onMoveStage(d.id, v)}>
                              <SelectTrigger className="h-7 text-xs w-auto min-w-[140px]">
                                <SelectValue placeholder="—">
                                  {stageMap[d.stage_id] && (
                                    <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: stageMap[d.stage_id].color }} />{stageMap[d.stage_id].name}</span>
                                  )}
                                </SelectValue>
                              </SelectTrigger>
                              <SelectContent>
                                {stages.map((st) => (
                                  <SelectItem key={st.id} value={st.id}>
                                    <span className="inline-flex items-center gap-2"><span className="h-2 w-2 rounded-full" style={{ background: st.color }} />{st.name}</span>
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </td>
                          <td className="px-3 py-2">
                            <Button asChild size="sm" variant="ghost" className="h-7 px-2" disabled={!d.contacts?.phone}>
                              <Link to="/leads/$id" params={{ id: d.id }}><PhoneCall className="h-3.5 w-3.5" /></Link>
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                    {items.length === 0 && <tr><td colSpan={11} className="px-3 py-10 text-center text-muted-foreground">Keine Leads in dieser Phase.</td></tr>}
                  </tbody>
                </table>
              </div>
            </TabsContent>
          );
        })}
      </Tabs>
    </Card>
  );
}

function StagesManager({ open, onOpenChange, orgId, stages }: { open: boolean; onOpenChange: (o: boolean) => void; orgId: string; stages: any[] }) {
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: ["pipeline", orgId] });

  const { data: scripts = [] } = useQuery({
    queryKey: ["call-scripts-for-stages", orgId],
    enabled: !!orgId && open,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("call_scripts")
        .select("id, name, script_type, is_active")
        .eq("organization_id", orgId)
        .eq("is_active", true)
        .order("name");
      if (error) throw error;
      return data ?? [];
    },
  });

  const updateStage = useMutation({
    mutationFn: async ({ id, patch }: { id: string; patch: any }) => {
      const { error } = await supabase.from("pipeline_stages").update(patch).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => refresh(),
    onError: (e: any) => toast.error(e?.message ?? "Speichern fehlgeschlagen"),
  });

  const deleteStage = useMutation({
    mutationFn: async (id: string) => {
      // Prüfen, ob Leads in dieser Phase vorhanden sind
      const { count, error: countErr } = await supabase
        .from("deals")
        .select("id", { count: "exact", head: true })
        .eq("stage_id", id);
      if (countErr) throw countErr;

      if ((count ?? 0) > 0) {
        const others = stages.filter((s: any) => s.id !== id);
        if (others.length === 0) throw new Error("Es gibt keine andere Phase, in die die Leads verschoben werden können.");
        const list = others.map((s: any, i: number) => `${i + 1}. ${s.name}`).join("\n");
        const answer = window.prompt(
          `In dieser Phase befinden sich ${count} Lead(s).\nIn welche Phase sollen sie verschoben werden?\n\n${list}\n\nBitte Nummer eingeben:`
        );
        if (answer === null) throw new Error("Abgebrochen");
        const pick = parseInt(answer.trim(), 10);
        if (!pick || pick < 1 || pick > others.length) throw new Error("Ungültige Auswahl");
        const target = others[pick - 1];
        const { error: moveErr } = await supabase
          .from("deals")
          .update({ stage_id: target.id })
          .eq("stage_id", id);
        if (moveErr) throw moveErr;
      }

      const { error } = await supabase.from("pipeline_stages").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => { refresh(); toast.success("Phase gelöscht"); },
    onError: (e: any) => {
      if (e?.message === "Abgebrochen") return;
      toast.error(e?.message ?? "Löschen fehlgeschlagen");
    },
  });

  const addStage = useMutation({
    mutationFn: async () => {
      const pipelineId = stages[0]?.pipeline_id;
      if (!pipelineId) throw new Error("Keine Pipeline gefunden");
      const nextPos = (stages.reduce((m, s) => Math.max(m, s.position ?? 0), 0) ?? 0) + 1;
      const color = STAGE_COLORS[stages.length % STAGE_COLORS.length];
      const { error } = await supabase.from("pipeline_stages").insert({
        organization_id: orgId, pipeline_id: pipelineId, name: "Neue Phase", position: nextPos, color,
      });
      if (error) throw error;
    },
    onSuccess: () => { refresh(); toast.success("Phase angelegt"); },
    onError: (e: any) => toast.error(e?.message ?? "Anlegen fehlgeschlagen"),
  });

  const move = (idx: number, dir: -1 | 1) => {
    const a = stages[idx];
    const b = stages[idx + dir];
    if (!a || !b) return;
    updateStage.mutate({ id: a.id, patch: { position: b.position } });
    updateStage.mutate({ id: b.id, patch: { position: a.position } });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>Pipeline-Phasen verwalten</DialogTitle>
          <DialogDescription>Phasen anlegen, umbenennen, einfärben, sortieren oder als Won/Lost markieren. Inline-Änderungen werden automatisch gespeichert.</DialogDescription>
        </DialogHeader>
        <div className="space-y-2 py-2 max-h-[60vh] overflow-y-auto">
          {stages.map((s: any, idx: number) => (
            <StageRow key={s.id} stage={s} idx={idx} total={stages.length}
              scripts={scripts as any[]}
              onMove={move}
              onPatch={(patch) => updateStage.mutate({ id: s.id, patch })}
              onDelete={() => { if (confirm(`Phase „${s.name}" löschen?`)) deleteStage.mutate(s.id); }}
            />
          ))}
          {stages.length === 0 && <div className="text-sm text-muted-foreground p-4 text-center">Keine Phasen.</div>}
        </div>
        <DialogFooter className="justify-between sm:justify-between">
          <Button variant="outline" onClick={() => addStage.mutate()} disabled={addStage.isPending}>
            <Plus className="h-4 w-4 mr-1.5" /> Phase hinzufügen
          </Button>
          <Button onClick={() => onOpenChange(false)}>Fertig</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function StageRow({ stage, idx, total, scripts, onMove, onPatch, onDelete }: {
  stage: any; idx: number; total: number;
  scripts: any[];
  onMove: (idx: number, dir: -1 | 1) => void;
  onPatch: (patch: any) => void;
  onDelete: () => void;
}) {
  const [name, setName] = useState(stage.name ?? "");
  const [color, setColor] = useState(stage.color ?? "#94a3b8");
  const [prob, setProb] = useState<string>(String(stage.win_probability ?? 0));
  const setWon = (v: boolean) => {
    const patch: any = { is_won_stage: v };
    if (v) { patch.is_lost_stage = false; patch.win_probability = 100; setProb("100"); }
    onPatch(patch);
  };
  const setLost = (v: boolean) => {
    const patch: any = { is_lost_stage: v };
    if (v) { patch.is_won_stage = false; patch.win_probability = 0; setProb("0"); }
    onPatch(patch);
  };
  const commitProb = () => {
    let n = parseFloat(prob.replace(",", "."));
    if (!Number.isFinite(n)) n = 0;
    n = Math.max(0, Math.min(100, n));
    if (n !== Number(stage.win_probability ?? 0)) onPatch({ win_probability: n });
    setProb(String(n));
  };
  return (
    <div className="flex items-center gap-2 p-2 border rounded-md bg-card flex-wrap">
      <div className="flex flex-col">
        <Button size="icon" variant="ghost" className="h-5 w-5" disabled={idx === 0} onClick={() => onMove(idx, -1)}><ArrowUp className="h-3 w-3" /></Button>
        <Button size="icon" variant="ghost" className="h-5 w-5" disabled={idx === total - 1} onClick={() => onMove(idx, 1)}><ArrowDown className="h-3 w-3" /></Button>
      </div>
      <input
        type="color"
        value={color}
        onChange={(e) => setColor(e.target.value)}
        onBlur={() => color !== stage.color && onPatch({ color })}
        className="h-8 w-8 rounded border cursor-pointer bg-transparent"
        aria-label="Farbe"
      />
      <Input
        value={name}
        onChange={(e) => setName(e.target.value)}
        onBlur={() => name && name !== stage.name && onPatch({ name })}
        className="h-8 flex-1 min-w-[180px]"
        placeholder="Phasenname"
      />
      <div className="inline-flex items-center gap-1" title="Gewinnwahrscheinlichkeit in Prozent (0–100)">
        <Input
          type="number"
          min={0}
          max={100}
          step={0.1}
          value={prob}
          onChange={(e) => setProb(e.target.value)}
          onBlur={commitProb}
          onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
          className="h-8 w-20 text-right"
          aria-label="Gewinnwahrscheinlichkeit in Prozent"
          disabled={!!stage.is_won_stage || !!stage.is_lost_stage}
        />
        <span className="text-xs text-muted-foreground">%</span>
      </div>
      <Select
        value={stage.default_call_type ?? "none"}
        onValueChange={(v) => onPatch({ default_call_type: v === "none" ? null : v, ...(v === "none" ? { default_script_id: null } : {}) })}
      >
        <SelectTrigger className="h-8 w-[140px]" title="Standard-Call-Typ für diese Phase">
          <SelectValue placeholder="Call-Typ" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="none">Kein Call-Typ</SelectItem>
          <SelectItem value="opening">Opening</SelectItem>
          <SelectItem value="setting">Setting</SelectItem>
          <SelectItem value="closing">Closing</SelectItem>
          <SelectItem value="discovery">Discovery</SelectItem>
        </SelectContent>
      </Select>
      <Select
        value={stage.default_script_id ?? "none"}
        onValueChange={(v) => onPatch({ default_script_id: v === "none" ? null : v })}
        disabled={!stage.default_call_type}
      >
        <SelectTrigger className="h-8 w-[180px]" title="Standard-Skript für diese Phase">
          <SelectValue placeholder="Standard-Skript" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="none">Auto (passend zum Typ)</SelectItem>
          {scripts
            .filter((s) => !stage.default_call_type || s.script_type === stage.default_call_type || s.script_type === "general")
            .map((s) => (
              <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
            ))}
        </SelectContent>
      </Select>
      <label className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
        <Switch checked={!!stage.is_won_stage} onCheckedChange={setWon} />
        <Trophy className="h-3.5 w-3.5 text-emerald-600" /> Gewonnen
      </label>
      <label className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
        <Switch checked={!!stage.is_lost_stage} onCheckedChange={setLost} />
        <XCircle className="h-3.5 w-3.5 text-red-600" /> Verloren
      </label>
      <Button size="icon" variant="ghost" className="h-8 w-8 text-red-600" onClick={onDelete}>
        <Trash2 className="h-4 w-4" />
      </Button>
    </div>
  );
}

function BulkAutomationDialog({
  open, onOpenChange, deals, stageById, onDone,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  deals: any[];
  stageById: Record<string, any>;
  onDone: () => void;
}) {
  const listFn = useServerFn(listAutomationsForStages);
  const runFn = useServerFn(bulkRunPhaseAutomation);
  const stageIds = useMemo(
    () => Array.from(new Set(deals.map((d) => d.stage_id).filter(Boolean))) as string[],
    [deals],
  );
  const dealsByStage = useMemo(() => {
    const m = new Map<string, any[]>();
    for (const d of deals) {
      if (!d.stage_id) continue;
      const a = m.get(d.stage_id) ?? [];
      a.push(d); m.set(d.stage_id, a);
    }
    return m;
  }, [deals]);

  const { data, isLoading } = useQuery({
    queryKey: ["bulk-automations", stageIds.sort().join(",")],
    enabled: open && stageIds.length > 0,
    queryFn: async () => await listFn({ data: { stageIds } }),
  });
  const automations: any[] = (data as any)?.automations ?? [];

  const runMut = useMutation({
    mutationFn: async (a: any) => {
      const dealIds = (dealsByStage.get(a.stage_id) ?? []).map((d) => d.id);
      return await runFn({ data: { automationId: a.id, dealIds } });
    },
    onSuccess: (res: any, a: any) => {
      const c = res?.counts ?? {};
      toast.success(
        `„${a.name}": ${c.executed ?? 0} ausgeführt · ${c.partial ?? 0} teilweise · ${c.skipped ?? 0} übersprungen · ${c.deferred ?? 0} verschoben · ${c.failed ?? 0} Fehler`,
      );
      onDone();
    },
    onError: (e: any) => toast.error(e?.message ?? "Bulk-Ausführung fehlgeschlagen"),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Zap className="h-4 w-4 text-cyan-600" /> Automation für Auswahl
          </DialogTitle>
          <DialogDescription>
            {deals.length} Lead{deals.length === 1 ? "" : "s"} ausgewählt in {stageIds.length} Phase{stageIds.length === 1 ? "" : "n"}.
            Es werden nur Automationen angeboten, die auf die jeweilige Phase passen.
          </DialogDescription>
        </DialogHeader>
        {isLoading ? (
          <div className="py-8 text-center text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 inline animate-spin mr-2" /> Lade Automationen…
          </div>
        ) : automations.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">
            Keine aktiven Phasen-Automationen für die gewählten Phasen.
          </p>
        ) : (
          <ul className="divide-y">
            {automations.map((a) => {
              const stage = stageById[a.stage_id];
              const targetCount = (dealsByStage.get(a.stage_id) ?? []).length;
              return (
                <li key={a.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-medium text-sm truncate">{a.name}</div>
                    <div className="text-xs text-muted-foreground truncate">
                      Phase: {stage?.name ?? "—"} · trifft {targetCount} Lead{targetCount === 1 ? "" : "s"}
                    </div>
                  </div>
                  <Button
                    size="sm"
                    disabled={targetCount === 0 || runMut.isPending}
                    onClick={() => runMut.mutate(a)}
                  >
                    {runMut.isPending ? <Loader2 className="h-3 w-3 mr-1 animate-spin" /> : <Zap className="h-3 w-3 mr-1" />}
                    Ausführen
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Schließen</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
