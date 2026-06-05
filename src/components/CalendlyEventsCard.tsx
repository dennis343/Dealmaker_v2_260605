// Zeigt Calendly-Buchungen (Termine) eines Leads inkl. Q&A des Buchenden.
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { CalendarDays, Mail, User, XCircle } from "lucide-react";
import { formatDateTimeCET } from "@/lib/format-date";

type Props = { caseId: string };

export function CalendlyEventsCard({ caseId }: Props) {
  const { data, isLoading } = useQuery({
    queryKey: ["calendly-events", caseId],
    queryFn: async () => {
      const { data, error } = await (supabase.from("calendly_events") as any)
        .select("id, event_name, invitee_name, invitee_email, start_time, end_time, status, questions_and_answers, cancel_reason, cancel_canceler_type, created_at")
        .eq("case_id", caseId)
        .order("start_time", { ascending: false });
      if (error) throw error;
      return (data ?? []) as any[];
    },
  });

  if (isLoading) return null;
  if (!data || data.length === 0) return null;

  return (
    <Card className="p-4 sm:p-5 lg:col-span-2">
      <div className="flex items-center gap-2 mb-3">
        <CalendarDays className="h-5 w-5 text-primary" />
        <h2 className="font-serif text-lg">Termin{data.length > 1 ? "e" : ""} aus Buchung</h2>
        <Badge variant="secondary">{data.length}</Badge>
      </div>
      <ul className="divide-y">
        {data.map((ev) => {
          const canceled = ev.status === "canceled";
          const qa: Array<{ question: string; answer: string }> = Array.isArray(ev.questions_and_answers) ? ev.questions_and_answers : [];
          return (
            <li key={ev.id} className="py-4 first:pt-0 last:pb-0 space-y-3">
              <div className="flex items-start justify-between gap-3 flex-wrap">
                <div className="min-w-0">
                  <div className="font-medium flex items-center gap-2 flex-wrap">
                    <span>{ev.event_name || "Termin"}</span>
                    {canceled ? (
                      <Badge variant="destructive" className="text-xs"><XCircle className="h-3 w-3 mr-1" />Abgesagt</Badge>
                    ) : (
                      <Badge className="text-xs">Bestätigt</Badge>
                    )}
                  </div>
                  <div className="text-sm text-muted-foreground mt-1">
                    {ev.start_time ? formatDateTimeCET(ev.start_time) : "Zeit unbekannt"}
                    {ev.end_time && ev.start_time && (
                      <> – {new Date(ev.end_time).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })}</>
                    )}
                  </div>
                </div>
              </div>

              {(ev.invitee_name || ev.invitee_email) && (
                <div className="text-sm flex flex-wrap gap-x-4 gap-y-1 text-muted-foreground">
                  {ev.invitee_name && <span className="flex items-center gap-1.5"><User className="h-3.5 w-3.5" />{ev.invitee_name}</span>}
                  {ev.invitee_email && (
                    <a href={`mailto:${ev.invitee_email}`} className="flex items-center gap-1.5 hover:text-foreground">
                      <Mail className="h-3.5 w-3.5" />{ev.invitee_email}
                    </a>
                  )}
                </div>
              )}

              {qa.length > 0 && (
                <div className="rounded-md bg-muted/40 p-3 space-y-2">
                  <div className="text-xs uppercase tracking-wide text-muted-foreground">Antworten aus dem Buchungsformular</div>
                  <dl className="text-sm space-y-2">
                    {qa.map((row, i) => (
                      <div key={i} className="grid grid-cols-1 sm:grid-cols-[14rem_1fr] gap-1 sm:gap-3">
                        <dt className="text-muted-foreground break-words">{row.question}</dt>
                        <dd className="break-words whitespace-pre-wrap">{row.answer || "—"}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              )}

              {canceled && ev.cancel_reason && (
                <div className="text-sm rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2">
                  <div className="text-xs uppercase tracking-wide text-destructive mb-1">
                    Absage{ev.cancel_canceler_type ? ` (${ev.cancel_canceler_type})` : ""}
                  </div>
                  <div className="whitespace-pre-wrap">{ev.cancel_reason}</div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
