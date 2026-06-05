import { createFileRoute, Link, Outlet, useMatches } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { CallDialog } from "@/components/CallDialog";
import { CallButton } from "@/components/CallButton";
import { EditLeadDialog } from "@/components/EditLeadDialog";
import { Phone, CheckCircle2, XCircle, Clock } from "lucide-react";
import { ScoreBadge } from "@/components/ScoreBadge";
import { ActivityTimeline } from "@/components/ActivityTimeline";
import { NotesSection } from "@/components/NotesSection";
import { CustomFieldsCard } from "@/components/CustomFieldsCard";
import { StageSelect } from "@/components/StageSelect";
import { NewTaskDialog } from "@/components/NewTaskDialog";
import { OwnerSelect } from "@/components/OwnerSelect";
import { LeadCallReport } from "@/components/call-intelligence/LeadCallReport";
import { StageAutomationsCard } from "@/components/StageAutomationsCard";
import { AutomationRunHistory } from "@/components/AutomationRunHistory";
import { CalendlyEventsCard } from "@/components/CalendlyEventsCard";
import { CompanyContextCard } from "@/components/lead/CompanyContextCard";
import { PaymentPlanCard } from "@/components/lead/PaymentPlanCard";

export const Route = createFileRoute("/_authenticated/leads/$id")({ component: LeadDetail });

function LeadDetail() {
  const matches = useMatches();
  const isChild = matches[matches.length - 1]?.routeId !== "/_authenticated/leads/$id";
  if (isChild) return <Outlet />;
  const { id } = Route.useParams();
  const { data, isLoading } = useQuery({
    queryKey: ["lead", id],
    queryFn: async () => {
      const { data, error } = await supabase.from("deals")
        .select("*, contacts(*), pipeline_stages(name), lead_sources(name)")
        .eq("id", id).maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  const { data: calls } = useQuery({
    queryKey: ["calls", id],
    queryFn: async () => {
      const { data, error } = await supabase.from("call_activities")
        .select("*, profiles:user_id(full_name, email)")
        .eq("case_id", id)
        .order("started_at", { ascending: false })
        .limit(50);
      if (error) throw error;
      return data ?? [];
    },
  });

  if (isLoading) return <div className="p-6 sm:p-8 text-muted-foreground">Wird geladen …</div>;
  if (!data) return <div className="p-6 sm:p-8">Nicht gefunden. <Link to="/leads" className="underline">Zurück</Link></div>;

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-4 max-w-5xl">
      <Link to="/leads" className="text-xs text-muted-foreground hover:underline">← Alle Leads</Link>
      <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-serif text-2xl sm:text-3xl break-words">
            {data.title || (data as any).contacts?.full_name}
          </h1>
          <div className="text-sm text-muted-foreground mt-1 flex items-center gap-2 flex-wrap">
            <span className="flex items-center gap-2">
              Phase: <StageSelect caseId={data.id} organizationId={data.organization_id} currentStageId={data.stage_id} />
            </span>
            <span>· Score <span className="font-mono text-foreground">{data.lead_score}</span></span>
            <ScoreBadge value={data.lead_score} />
            {data.call_attempt_count ? (
              <span className="text-xs">
                · {data.call_attempt_count} Anrufe · {data.reached_count} erreicht · {data.appointment_count} Termine
              </span>
            ) : null}
            {(data as any).deal_temperature ? (
              <span
                className={
                  "text-[10px] uppercase tracking-wide px-1.5 py-0.5 rounded border " +
                  ((data as any).deal_temperature === "hot" ? "border-rose-500 text-rose-600 bg-rose-50 dark:bg-rose-950/30" :
                   (data as any).deal_temperature === "warm" ? "border-amber-500 text-amber-700 bg-amber-50 dark:bg-amber-950/30" :
                   (data as any).deal_temperature === "critical" ? "border-rose-700 text-rose-800 bg-rose-100 dark:bg-rose-950/40" :
                   (data as any).deal_temperature === "cold" ? "border-sky-500 text-sky-700 bg-sky-50 dark:bg-sky-950/30" :
                   "border-muted text-muted-foreground")
                }
              >
                {(data as any).deal_temperature}
              </span>
            ) : null}
          </div>
          {Array.isArray((data as any).auto_tags) && (data as any).auto_tags.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1">
              {(data as any).auto_tags.slice(0, 8).map((t: string) => (
                <span key={t} className="text-[10px] px-1.5 py-0.5 rounded bg-muted text-muted-foreground border border-border">
                  {t}
                </span>
              ))}
            </div>
          )}
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <CallButton phone={(data as any).contacts?.phone} size="md" label="Anrufen" caseId={data.id} contactId={data.contact_id} />
          <CallDialog caseId={data.id} contactId={data.contact_id} organizationId={data.organization_id} />
          <NewTaskDialog caseId={data.id} contactId={data.contact_id} />
          <EditLeadDialog caseId={data.id} organizationId={data.organization_id} />
        </div>
      </div>
      <div className="grid lg:grid-cols-2 gap-4">
        <Card className="p-4 sm:p-5">
          <h2 className="font-serif text-lg mb-3">Kontakt</h2>
          <dl className="text-sm space-y-2">
            <div className="grid grid-cols-[7rem_1fr] sm:grid-cols-[8rem_1fr] gap-2">
              <dt className="text-muted-foreground">Name</dt>
              <dd className="break-words">{(data as any).contacts?.full_name}</dd>
            </div>
            <div className="grid grid-cols-[7rem_1fr] sm:grid-cols-[8rem_1fr] gap-2">
              <dt className="text-muted-foreground">E-Mail</dt>
              <dd className="break-all">{(data as any).contacts?.email}</dd>
            </div>
            <div className="grid grid-cols-[7rem_1fr] sm:grid-cols-[8rem_1fr] gap-2">
              <dt className="text-muted-foreground">Telefon</dt>
              <dd>{(data as any).contacts?.phone}</dd>
            </div>
            <div className="grid grid-cols-[7rem_1fr] sm:grid-cols-[8rem_1fr] gap-2 items-center pt-2">
              <dt className="text-muted-foreground">Zuständig</dt>
              <dd className="min-w-0"><OwnerSelect caseId={data.id} organizationId={data.organization_id} currentOwnerId={data.owner_id} /></dd>
            </div>
          </dl>
        </Card>
        <Card className="p-4 sm:p-5">
          <h2 className="font-serif text-lg mb-3">Lead-Daten</h2>
          <dl className="text-sm space-y-2">
            <div className="grid grid-cols-[7rem_1fr] sm:grid-cols-[8rem_1fr] gap-2">
              <dt className="text-muted-foreground">Anliegen</dt>
              <dd className="break-words">{data.occasion || "—"}</dd>
            </div>
            <div className="grid grid-cols-[7rem_1fr] sm:grid-cols-[8rem_1fr] gap-2">
              <dt className="text-muted-foreground">Schulden</dt>
              <dd>{data.debt_amount ? `${Number(data.debt_amount).toLocaleString("de-DE")} €` : "—"}</dd>
            </div>
            <div className="grid grid-cols-[7rem_1fr] sm:grid-cols-[8rem_1fr] gap-2">
              <dt className="text-muted-foreground">Land</dt>
              <dd>{data.debt_country ?? "—"}</dd>
            </div>
            <div className="grid grid-cols-[7rem_1fr] sm:grid-cols-[8rem_1fr] gap-2">
              <dt className="text-muted-foreground">Lead-Quelle</dt>
              <dd>{(data as any).lead_sources?.name ?? "—"}</dd>
            </div>
          </dl>
        </Card>
        <Card className="p-4 sm:p-5 lg:col-span-2">
          <h2 className="font-serif text-lg mb-3">Notiz zum Lead</h2>
          <p className="text-sm whitespace-pre-wrap text-foreground/80">{data.free_text || "—"}</p>
        </Card>
        <CustomFieldsCard caseId={data.id} organizationId={data.organization_id} mode="edit" />
        <PaymentPlanCard dealId={data.id} organizationId={data.organization_id} signedAt={data.won_at ?? null} />
        <CompanyContextCard
          leadId={data.id}
          initialUrl={(data as any).company_context_url ?? null}
          initialContext={(data as any).company_context ?? null}
          fetchedAt={(data as any).company_context_fetched_at ?? null}
        />
        <NotesSection caseId={data.id} organizationId={data.organization_id} />
        <CalendlyEventsCard caseId={data.id} />
        <ActivityTimeline caseId={data.id} createdAt={data.created_at} />
        <LeadCallReport dealId={data.id} organizationId={data.organization_id} />
        <StageAutomationsCard dealId={data.id} stageId={data.stage_id} />
        <AutomationRunHistory dealId={data.id} />
        <CallHistoryCard
          calls={calls ?? []}
          caseId={data.id}
          contactId={data.contact_id}
          organizationId={data.organization_id}
        />
        <Card className="p-4 sm:p-5 lg:col-span-2">
          <details>
            <summary className="cursor-pointer list-none flex items-center justify-between gap-3">
              <h2 className="font-serif text-lg">Score-Begründung</h2>
              <span className="text-xs text-muted-foreground">Details anzeigen</span>
            </summary>
            <div className="mt-3">
            {(() => {
              const exp: any = data.score_explanation;
              const matched: any[] = exp?.matched ?? [];
              const total: number = exp?.total ?? data.lead_score ?? 0;
              const tier =
                total >= 80
                  ? { label: "Besonders erfolgversprechend", tone: "bg-emerald-600 text-white", hint: "Top-Priorität – sofort kontaktieren." }
                  : total >= 50
                  ? { label: "Erfolgversprechend", tone: "bg-blue-600 text-white", hint: "Hohe Abschlusschance – zeitnah bearbeiten." }
                  : total >= 25
                  ? { label: "Bedingt erfolgversprechend", tone: "bg-amber-500 text-white", hint: "Potenzial vorhanden – qualifizieren." }
                  : { label: "Wenig erfolgversprechend", tone: "bg-muted text-foreground", hint: "Geringe Priorität – erst bei Kapazität." };
              if (!matched.length)
                return <p className="text-sm text-muted-foreground">Noch keine Regeln zutreffend (Score 0). Erfasse Schulden, Land oder Anliegen, um den Score zu aktivieren.</p>;
              return (
                <>
                  <ul className="text-sm divide-y">
                    {matched.map((m: any, i: number) => (
                      <li key={i} className="py-2 flex items-center justify-between gap-3">
                        <span className="min-w-0 break-words">{m.name}</span>
                        <Badge variant={m.points >= 0 ? "default" : "destructive"} className="font-mono shrink-0">{m.points > 0 ? "+" : ""}{m.points}</Badge>
                      </li>
                    ))}
                    <li className="py-2 flex items-center justify-between font-medium">
                      <span>Gesamt</span><span className="font-mono">{total}</span>
                    </li>
                  </ul>
                  <div className="mt-4 rounded-lg border p-3 flex items-start justify-between gap-3 flex-wrap">
                    <div className="min-w-0">
                      <div className="text-xs uppercase tracking-wide text-muted-foreground">Einstufung</div>
                      <div className="text-sm text-muted-foreground mt-1">{tier.hint}</div>
                      <div className="text-[11px] text-muted-foreground mt-2">Schwellen: ≥80 besonders · ≥50 erfolgversprechend · ≥25 bedingt · &lt;25 wenig</div>
                    </div>
                    <span className={`px-3 py-1 rounded-full text-sm font-medium ${tier.tone}`}>{tier.label}</span>
                  </div>
                  <p className="text-[11px] text-muted-foreground mt-3">Hinweis: Bei Schwellenregeln (z. B. Schulden) zählt nur die höchste zutreffende Stufe – Punkte werden nicht aufaddiert.</p>
                </>
              );
            })()}
            </div>
          </details>
        </Card>
      </div>
    </div>
  );
}

import { useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { formatDateTimeCET } from "@/lib/format-date";

function CallHistoryCard({
  calls, caseId, contactId, organizationId,
}: { calls: any[]; caseId: string; contactId: string | null; organizationId: string }) {
  const [expandedAll, setExpandedAll] = useState(false);
  const [openMap, setOpenMap] = useState<Record<string, boolean>>({});

  return (
    <Card className="p-4 sm:p-5 lg:col-span-2">
      <div className="flex items-center justify-between mb-3 gap-2 flex-wrap">
        <h2 className="font-serif text-lg">Anrufhistorie</h2>
        <CallDialog caseId={caseId} contactId={contactId} organizationId={organizationId}
          trigger={<button className="text-xs text-primary hover:underline flex items-center gap-1"><Phone className="h-3 w-3" />Neuer Eintrag</button>} />
      </div>
      {!calls.length ? (
        <p className="text-sm text-muted-foreground">Noch keine Anrufe protokolliert.</p>
      ) : (
        <>
          <ul className="divide-y">
            {(expandedAll ? calls : calls.slice(0, 10)).map((c, idx) => {
              const defaultOpen = idx < 2;
              const isOpen = openMap[c.id] ?? defaultOpen;
              return (
                <li key={c.id} className="py-2.5 text-sm">
                  <button
                    onClick={() => setOpenMap((p) => ({ ...p, [c.id]: !isOpen }))}
                    className="w-full flex items-start gap-3 text-left hover:bg-muted/30 -mx-2 px-2 py-1 rounded transition"
                  >
                    <span className="mt-0.5 shrink-0">
                      {isOpen ? <ChevronDown className="h-4 w-4 text-muted-foreground" /> : <ChevronRight className="h-4 w-4 text-muted-foreground" />}
                    </span>
                    <span className="mt-0.5 shrink-0">
                      {c.was_reached ? <CheckCircle2 className="h-4 w-4 text-emerald-600" /> :
                       c.was_reached === false ? <XCircle className="h-4 w-4 text-muted-foreground" /> :
                       <Clock className="h-4 w-4 text-muted-foreground" />}
                    </span>
                    <span className="flex-1 min-w-0">
                      <span className="flex items-center gap-2 flex-wrap">
                        <span className="font-medium capitalize">{c.call_type}</span>
                        {c.result_label && <Badge variant="outline" className="text-xs">{c.result_label}</Badge>}
                        {c.appointment_scheduled && <Badge className="text-xs">Termin</Badge>}
                        {c.callback_requested && <Badge variant="secondary" className="text-xs">Rückruf</Badge>}
                      </span>
                      <span className="block text-xs text-muted-foreground mt-0.5">
                        {formatDateTimeCET(c.started_at)} · {c.profiles?.full_name ?? c.profiles?.email ?? "—"}
                        {c.duration_seconds ? ` · ${Math.round(c.duration_seconds / 60)} Min.` : ""}
                      </span>
                    </span>
                  </button>
                  {isOpen && (
                    <div className="ml-11 mt-2 space-y-2">
                      {c.note && (
                        <p className="text-foreground/80 whitespace-pre-wrap break-words text-sm bg-muted/30 rounded p-3">
                          {c.note}
                        </p>
                      )}
                      <div className="flex items-center gap-2 flex-wrap">
                        <NewTaskDialog
                          caseId={caseId}
                          contactId={contactId}
                          trigger={
                            <Button size="sm" variant="outline" className="h-7 text-xs gap-1">
                              <Phone className="h-3 w-3" /> Folgeaufgabe / Termin anlegen
                            </Button>
                          }
                        />
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          {calls.length > 10 && (
            <div className="mt-3 flex justify-center">
              <Button variant="ghost" size="sm" onClick={() => setExpandedAll((v) => !v)}>
                {expandedAll ? "Einklappen" : `${calls.length - 10} weitere Anrufe anzeigen`}
              </Button>
            </div>
          )}
        </>
      )}
    </Card>
  );
}
