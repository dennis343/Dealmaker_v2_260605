import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ScaleBand } from "@/components/ScaleBand";
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid } from "recharts";
import { AlertTriangle, TrendingUp, Lightbulb, Download, ChevronLeft } from "lucide-react";

export const Route = createFileRoute("/_authenticated/leads/$id/calls/$sessionId")({
  component: CallSessionReport,
});

const EMOTION_SCORE: Record<string, number> = {
  angry: -2, frustrated: -1.5, skeptical: -1, neutral: 0, interested: 1, enthusiastic: 2, happy: 1.5,
};

function CallSessionReport() {
  const { id, sessionId } = Route.useParams();

  const { data: session, isLoading } = useQuery({
    queryKey: ["call-session", sessionId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("call_sessions")
        .select("*, profiles:user_id(full_name, email), deals:deal_id(title, contacts(full_name))")
        .eq("id", sessionId)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  const { data: events } = useQuery({
    queryKey: ["call-session-events", sessionId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("call_events")
        .select("*")
        .eq("session_id", sessionId)
        .order("occurred_at")
        .limit(2000);
      if (error) throw error;
      return data ?? [];
    },
  });

  if (isLoading) return <div className="p-6 text-muted-foreground">Wird geladen …</div>;
  if (!session) return <div className="p-6">Sitzung nicht gefunden. <Link to="/leads/$id" params={{ id }} className="underline">Zurück zum Lead</Link></div>;

  const a: any = session.analysis || {};
  const objections: any[] = a.key_objections || [];
  const signals: string[] = a.buying_signals || [];
  const recs: string[] = a.recommendations || [];

  const chartData = (events ?? [])
    .filter((e: any) => e.emotion)
    .map((e: any, idx: number) => ({
      idx,
      time: new Date(e.occurred_at).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
      score: EMOTION_SCORE[e.emotion] ?? 0,
      label: e.emotion,
    }));

  const downloadTranscript = () => {
    const text = (events ?? [])
      .map((e: any) => `[${new Date(e.occurred_at).toLocaleTimeString("de-DE")}] ${e.event_type}${e.transcript_segment ? ": " + e.transcript_segment : ""}${e.coaching_hint ? "  // Hint: " + e.coaching_hint : ""}`)
      .join("\n");
    const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `call-session-${sessionId}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-4 max-w-5xl">
      <Link to="/leads/$id" params={{ id }} className="text-xs text-muted-foreground hover:underline inline-flex items-center gap-1">
        <ChevronLeft className="h-3 w-3" /> Zurück zum Lead
      </Link>

      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h1 className="font-serif text-2xl">Call-Report</h1>
          <p className="text-sm text-muted-foreground mt-1">
            {(session as any).deals?.title || (session as any).deals?.contacts?.full_name || "Lead"} ·{" "}
            {new Date(session.started_at).toLocaleString("de-DE")}
            {session.duration_sec ? ` · ${Math.round(session.duration_sec / 60)} Min.` : ""}
            {(session as any).profiles?.full_name ? ` · ${(session as any).profiles.full_name}` : ""}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="outline">{session.status}</Badge>
          {typeof session.lead_score_delta === "number" && (
            <ScaleBand scaleKey="call_score_delta" value={session.lead_score_delta} variant="value" />
          )}
          <Button size="sm" variant="outline" onClick={downloadTranscript}>
            <Download className="h-3.5 w-3.5 mr-1.5" /> Transkript
          </Button>
        </div>
      </div>

      {a.summary && (
        <Card className="p-4">
          <h2 className="font-serif text-lg mb-2">Zusammenfassung</h2>
          <p className="text-sm whitespace-pre-wrap text-foreground/90">{a.summary}</p>
        </Card>
      )}

      {chartData.length > 1 && (
        <Card className="p-4">
          <h2 className="font-serif text-lg mb-3">Emotionsverlauf</h2>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                <XAxis dataKey="time" tick={{ fontSize: 10 }} />
                <YAxis domain={[-2, 2]} ticks={[-2, -1, 0, 1, 2]} tick={{ fontSize: 10 }} />
                <Tooltip formatter={(v: any, _n: any, p: any) => [p?.payload?.label ?? v, "Stimmung"]} />
                <Line type="monotone" dataKey="score" stroke="hsl(var(--primary))" strokeWidth={2} dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>
      )}

      <div className="grid md:grid-cols-2 gap-3">
        <Card className="p-4 border-l-4" style={{ borderLeftColor: "var(--accent-objection, #DC2626)" }}>
          <h3 className="font-medium flex items-center gap-2 mb-3"><AlertTriangle className="h-4 w-4 text-destructive" /> Einwände</h3>
          {objections.length === 0 ? <p className="text-sm text-muted-foreground">Keine Einwände erkannt.</p> : (
            <ul className="text-sm space-y-2">
              {objections.map((o, i) => {
                const matchingEvent = (events ?? []).find((e: any) => e.objection_phrase === o.phrase);
                const ts = matchingEvent ? new Date(matchingEvent.occurred_at).toLocaleTimeString("de-DE") : null;
                return (
                  <li key={i} className="border-l-2 border-destructive/30 pl-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs uppercase tracking-wide text-muted-foreground">{o.type}</span>
                      {ts && <span className="text-[10px] text-muted-foreground font-mono">{ts}</span>}
                    </div>
                    <p className="text-foreground/90">"{o.phrase}"</p>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <Card className="p-4 border-l-4" style={{ borderLeftColor: "var(--accent-buying-signal, #16a34a)" }}>
          <h3 className="font-medium flex items-center gap-2 mb-3"><TrendingUp className="h-4 w-4 text-emerald-600" /> Kaufsignale</h3>
          {signals.length === 0 ? <p className="text-sm text-muted-foreground">Keine Kaufsignale erkannt.</p> : (
            <ul className="text-sm space-y-1 list-disc pl-5">{signals.map((s, i) => <li key={i}>{s}</li>)}</ul>
          )}
        </Card>

        {recs.length > 0 && (
          <Card className="p-4 border-l-4 md:col-span-2" style={{ borderLeftColor: "var(--accent-hint, #C9952A)" }}>
            <h3 className="font-medium flex items-center gap-2 mb-3"><Lightbulb className="h-4 w-4" style={{ color: "#C9952A" }} /> Empfehlungen</h3>
            <ul className="text-sm space-y-1 list-disc pl-5">{recs.map((r, i) => <li key={i}>{r}</li>)}</ul>
          </Card>
        )}
      </div>

      <Card className="p-4">
        <details>
          <summary className="cursor-pointer font-medium text-sm">Transkript & Events ({events?.length ?? 0})</summary>
          <ul className="divide-y mt-3 max-h-[28rem] overflow-y-auto">
            {(events ?? []).map((e: any) => (
              <li key={e.id} className="py-2 text-xs">
                <div className="flex items-center gap-2 text-muted-foreground flex-wrap">
                  <span className="font-mono">{new Date(e.occurred_at).toLocaleTimeString("de-DE")}</span>
                  <Badge variant="outline" className="text-[10px]">{e.event_type}</Badge>
                  {e.objection_detected && <Badge variant="destructive" className="text-[10px]">Einwand</Badge>}
                  {e.buying_signal && <Badge className="text-[10px] bg-emerald-600">Signal</Badge>}
                  {e.emotion && <span className="text-[10px]">{e.emotion}</span>}
                </div>
                {e.transcript_segment && <p className="mt-1 text-foreground/80">{e.transcript_segment}</p>}
                {e.coaching_hint && <p className="mt-1 italic" style={{ color: "#C9952A" }}>💡 {e.coaching_hint}</p>}
              </li>
            ))}
          </ul>
        </details>
      </Card>
    </div>
  );
}
