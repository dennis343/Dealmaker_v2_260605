// Recent call_sessions across the org with KPIs and link to lead detail.
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ChevronRight, Loader2 } from "lucide-react";

export function CallSessionsListTab() {
  const { data, isLoading } = useQuery({
    queryKey: ["admin-call-sessions"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("call_sessions")
        .select("id, started_at, ended_at, duration_sec, status, lead_score_delta, deal_id, user_id, analysis, deals:deal_id(title, contacts(full_name))")
        .order("started_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      return data ?? [];
    },
  });

  if (isLoading) return <div className="flex items-center gap-2 text-muted-foreground text-sm"><Loader2 className="h-4 w-4 animate-spin" /> Lädt …</div>;
  if (!data || data.length === 0) return <Card className="p-6 text-sm text-muted-foreground">Noch keine Gesprächssitzungen aufgezeichnet.</Card>;

  return (
    <div className="space-y-2">
      {data.map((s: any) => {
        const objections = s.analysis?.key_objections?.length ?? 0;
        const signals = s.analysis?.buying_signals?.length ?? 0;
        return (
          <Card key={s.id} className="p-3 flex items-center gap-3 hover:bg-muted/40 transition-colors">
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm font-medium truncate">{s.deals?.title || s.deals?.contacts?.full_name || "Unbekannter Lead"}</span>
                <Badge variant="outline" className="text-[10px]">{s.status}</Badge>
                {typeof s.lead_score_delta === "number" && (
                  <Badge className={`text-[10px] font-mono ${s.lead_score_delta >= 0 ? "" : "bg-destructive"}`}>
                    Δ {s.lead_score_delta > 0 ? "+" : ""}{s.lead_score_delta}
                  </Badge>
                )}
              </div>
              <div className="text-xs text-muted-foreground mt-0.5">
                {new Date(s.started_at).toLocaleString("de-DE")}
                {s.duration_sec ? ` · ${Math.round(s.duration_sec / 60)} Min.` : ""}
                {objections ? ` · ${objections} Einwände` : ""}
                {signals ? ` · ${signals} Kaufsignale` : ""}
              </div>
            </div>
            {s.deal_id && (
              <Link
                to="/leads/$id/calls/$sessionId"
                params={{ id: s.deal_id, sessionId: s.id }}
                className="text-xs text-primary hover:underline flex items-center gap-1 shrink-0"
              >
                Report <ChevronRight className="h-3 w-3" />
              </Link>
            )}
          </Card>
        );
      })}
    </div>
  );
}
