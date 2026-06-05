import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CalendarDays, Clock, User, ExternalLink, Download } from "lucide-react";
import { buildICS, downloadICS } from "@/lib/ics";
import { ModuleExplainer } from "@/components/ModuleExplainer";

export const Route = createFileRoute("/_authenticated/appointments")({ component: Appointments });

function Appointments() {
  const { data, isLoading } = useQuery({
    queryKey: ["appointments"],
    queryFn: async () => {
      const since = new Date(); since.setDate(since.getDate() - 1);
      const { data, error } = await supabase.from("calendly_events")
        .select("*, deals:case_id(id, title, lead_score, lead_score_label), contacts:contact_id(full_name, email, phone)")
        .gte("start_time", since.toISOString())
        .order("start_time", { ascending: true })
        .limit(100);
      if (error) throw error;
      return data ?? [];
    },
  });

  const today = new Date(); today.setHours(0, 0, 0, 0);
  const todayEnd = new Date(today); todayEnd.setDate(today.getDate() + 1);
  const todays = (data ?? []).filter((e: any) => e.start_time && new Date(e.start_time) >= today && new Date(e.start_time) < todayEnd);
  const upcoming = (data ?? []).filter((e: any) => e.start_time && new Date(e.start_time) >= todayEnd);

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-5xl">
      <div>
        <h1 className="font-serif text-2xl sm:text-3xl">Termine</h1>
        <p className="text-sm text-muted-foreground mt-1">Calendly-Erstberatungen, automatisch verknüpft mit Leads.</p>
      </div>

      <ModuleExplainer
        intro={'Alle Calendly-Erstberatungen und Folgetermine in einer Übersicht — getrennt nach „Heute" und „Demnächst". Jeder Termin ist automatisch mit dem zugehörigen Lead verknüpft, du springst per Klick in die Akte oder lädst den Kalender-Eintrag (.ics) herunter.'}
        benefits={[
          "Keine doppelte Pflege: Termine entstehen automatisch aus Calendly",
          "Direkter Link zum Lead — vorbereitet ins Gespräch starten",
          "ICS-Download für Outlook, Apple Kalender, Google Kalender",
        ]}
        sections={[
          {
            title: "Was du siehst",
            items: [
              { label: "Zeit & Dauer", description: "Start und geplante Länge des Gesprächs." },
              { label: "Teilnehmer", description: "Name, E-Mail, Telefon des Leads." },
              { label: "Lead-Score", description: "Sofortige Einschätzung der Termin-Qualität." },
              { label: "Calendly-Link", description: "Direktsprung zum Original-Event." },
            ],
          },
        ]}
      />

      <Section title="Heute" count={todays.length} items={todays} loading={isLoading} emptyText="Für heute sind keine Termine geplant. Neue Termine erscheinen automatisch, sobald Leads über Calendly buchen." />
      <Section title="Demnächst" count={upcoming.length} items={upcoming} loading={isLoading} emptyText="Aktuell keine bevorstehenden Termine. Buchungen aus Calendly werden hier in Echtzeit angezeigt." />
    </div>
  );
}

function Section({ title, count, items, loading, emptyText }: { title: string; count: number; items: any[]; loading: boolean; emptyText: string }) {
  return (
    <div>
      <h2 className="font-serif text-xl mb-3 flex items-center gap-2">
        <CalendarDays className="h-5 w-5 text-primary" /> {title} <Badge variant="secondary">{count}</Badge>
      </h2>
      <Card>
        {loading ? (
          <div className="p-6 text-sm text-muted-foreground">Wird geladen …</div>
        ) : items.length === 0 ? (
          <div className="p-6 text-sm text-muted-foreground">{emptyText}</div>
        ) : (
          <ul className="divide-y">
            {items.map((e) => (
              <li key={e.id} className="p-4 flex items-start gap-4">
                <div className="text-center min-w-16">
                  <div className="text-2xl font-serif">{e.start_time ? new Date(e.start_time).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" }) : "—"}</div>
                  <div className="text-xs text-muted-foreground">{e.start_time ? new Date(e.start_time).toLocaleDateString("de-DE", { day: "2-digit", month: "short" }) : ""}</div>
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-medium">{e.event_name}</span>
                    {e.status === "canceled" && <Badge variant="destructive">Abgesagt</Badge>}
                    {e.status === "active" && <Badge>Aktiv</Badge>}
                  </div>
                  <div className="text-sm text-muted-foreground mt-1 flex items-center gap-2 flex-wrap">
                    <User className="h-3 w-3" /> {e.invitee_name ?? e.contacts?.full_name ?? "—"}
                    {e.invitee_email && <span>· {e.invitee_email}</span>}
                    {e.end_time && <span className="flex items-center gap-1"><Clock className="h-3 w-3" />{Math.round((new Date(e.end_time).getTime() - new Date(e.start_time).getTime())/60000)} Min.</span>}
                  </div>
                  {e.deals && (
                    <Link to="/leads/$id" params={{ id: e.deals.id }} className="mt-1 inline-flex items-center gap-1 text-xs text-primary hover:underline">
                      Lead öffnen <ExternalLink className="h-3 w-3" />
                      <span className="text-muted-foreground ml-1">Score {e.deals.lead_score}</span>
                    </Link>
                  )}
                </div>
                {e.start_time && e.end_time && (
                  <Button variant="ghost" size="sm" onClick={() => {
                    const ics = buildICS({
                      uid: e.id,
                      summary: e.event_name ?? "Termin",
                      description: `${e.invitee_name ?? ""} ${e.invitee_email ? `<${e.invitee_email}>` : ""}`.trim(),
                      start: e.start_time, end: e.end_time,
                    });
                    downloadICS(`termin-${e.id}.ics`, ics);
                  }}>
                    <Download className="h-4 w-4 mr-1" /> ICS
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
