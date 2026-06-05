// Floating live coaching overlay. Subscribes to broadcast channel
// `call:{session_id}`, renders the most recent emotion / objection /
// buying signal / hint with brand-aligned color accents.
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ThumbsUp, ThumbsDown, X, AlertTriangle, TrendingUp, Lightbulb } from "lucide-react";

type CallEvent = {
  id: string;
  event_type: string;
  transcript_segment: string | null;
  emotion: string | null;
  objection_detected: boolean;
  objection_type: string | null;
  objection_phrase: string | null;
  buying_signal: boolean;
  coaching_hint: string | null;
  urgency: number | null;
};

export function LiveCallCoachingOverlay({
  sessionId,
  onClose,
}: {
  sessionId: string;
  onClose?: () => void;
}) {
  const [events, setEvents] = useState<CallEvent[]>([]);
  const [latest, setLatest] = useState<CallEvent | null>(null);

  useEffect(() => {
    if (!sessionId) return;
    // Initial load
    supabase
      .from("call_events")
      .select("*")
      .eq("session_id", sessionId)
      .order("occurred_at", { ascending: false })
      .limit(10)
      .then(({ data }) => setEvents((data ?? []) as CallEvent[]));

    const ch = supabase
      .channel(`call:${sessionId}`)
      .on("broadcast", { event: "event" }, ({ payload }) => {
        const ev = payload as CallEvent;
        setLatest(ev);
        setEvents((prev) => [ev, ...prev].slice(0, 20));
        // Auto-dismiss neutral hints after 8s
        if (!ev.objection_detected && !ev.buying_signal) {
          setTimeout(() => setLatest((cur) => (cur?.id === ev.id ? null : cur)), 8000);
        }
      })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [sessionId]);

  const sendFeedback = async (event: CallEvent, helpful: boolean) => {
    await supabase.from("call_events").update({ rep_feedback: helpful ? "helpful" : "not_relevant" }).eq("id", event.id);
  };

  return (
    <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 w-[min(540px,calc(100vw-2rem))] animate-in slide-in-from-bottom-4 duration-200">
      <Card className="p-3 shadow-2xl backdrop-blur supports-[backdrop-filter]:bg-card/90 border-2">
        <div className="flex items-center justify-between mb-2">
          <div className="text-xs font-medium flex items-center gap-2">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full rounded-full bg-emerald-500 opacity-75 animate-ping" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
            </span>
            Live-Coaching
          </div>
          {onClose && (
            <Button size="sm" variant="ghost" className="h-6 w-6 p-0" onClick={onClose}><X className="h-3.5 w-3.5" /></Button>
          )}
        </div>

        {latest ? (
          <EventCard event={latest} onFeedback={sendFeedback} />
        ) : (
          <div className="text-xs text-muted-foreground py-3 text-center">Lausche Gespräch…</div>
        )}

        {events.length > 0 && (
          <div className="mt-3 border-t pt-2 max-h-40 overflow-y-auto space-y-1">
            {events.slice(0, 6).map((e) => (
              <div key={e.id} className="text-[11px] flex items-center gap-2">
                <Badge variant={e.buying_signal ? "default" : e.objection_detected ? "destructive" : "secondary"} className="text-[9px] shrink-0">
                  {e.buying_signal ? "Kauf" : e.objection_detected ? "Einwand" : "Hint"}
                </Badge>
                <span className="text-muted-foreground truncate">{e.coaching_hint ?? e.transcript_segment ?? "—"}</span>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

function EventCard({ event, onFeedback }: { event: CallEvent; onFeedback: (e: CallEvent, helpful: boolean) => void }) {
  const isObjection = event.objection_detected;
  const isBuying = event.buying_signal;
  const accent = isObjection
    ? "border-l-[var(--accent-objection)] bg-[color-mix(in_oklab,var(--accent-objection)_8%,transparent)]"
    : isBuying
    ? "border-l-[var(--accent-buying-signal)] bg-[color-mix(in_oklab,var(--accent-buying-signal)_10%,transparent)]"
    : "border-l-[var(--accent-hint)] bg-[color-mix(in_oklab,var(--accent-hint)_8%,transparent)]";
  const Icon = isObjection ? AlertTriangle : isBuying ? TrendingUp : Lightbulb;
  const iconColor = isObjection ? "text-[var(--accent-objection)]" : isBuying ? "text-[var(--accent-buying-signal)]" : "text-[var(--accent-hint)]";
  return (
    <div className={`rounded-md border-l-4 px-3 py-2 ${accent}`}>
      <div className="flex items-start gap-2">
        <Icon className={`h-4 w-4 mt-0.5 shrink-0 ${iconColor}`} />
        <div className="min-w-0 flex-1">
          <div className="text-sm font-medium leading-snug">
            {event.coaching_hint ?? (isBuying ? "Kaufsignal — verbindlich nächsten Schritt sichern." : isObjection ? "Einwand erkannt — Ursache klären." : "Hinweis")}
          </div>
          {event.transcript_segment && (
            <div className="text-xs text-muted-foreground mt-1 italic line-clamp-2">"{event.transcript_segment}"</div>
          )}
          <div className="flex items-center gap-2 mt-2 flex-wrap">
            {event.emotion && <Badge variant="outline" className="text-[10px]">{event.emotion}</Badge>}
            {event.objection_type && <Badge variant="outline" className="text-[10px]">Typ: {event.objection_type}</Badge>}
            <div className="ml-auto flex gap-1">
              <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => onFeedback(event, true)}>
                <ThumbsUp className="h-3 w-3 mr-1" /> Hilfreich
              </Button>
              <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => onFeedback(event, false)}>
                <ThumbsDown className="h-3 w-3 mr-1" /> Unpassend
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
