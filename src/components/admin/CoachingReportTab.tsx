// Coaching report — embedded as a tab inside Call-Coach.
// Body extracted from the legacy /admin/coaching page so navigation can
// consolidate "Call-Coach" + "Coaching-Report" into one entry.
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Phone, TrendingUp, TrendingDown, AlertTriangle, Trophy } from "lucide-react";
import { ScaleBand } from "@/components/ScaleBand";

type RepStats = {
  user_id: string;
  organization_id: string;
  calls_total: number;
  calls_analyzed: number;
  avg_duration_sec: number | null;
  avg_score_delta: number | null;
  positive_calls: number;
  negative_calls: number;
  calls_30d: number;
  last_call_at: string | null;
};

type ObjectionRow = {
  user_id: string;
  objection_type: string;
  occurrences: number;
  lost_after: number;
  fail_rate_pct: number | null;
};

function fmtDur(sec: number | null) {
  if (!sec) return "—";
  const m = Math.floor(sec / 60), s = sec % 60;
  return `${m}m ${s.toString().padStart(2, "0")}s`;
}

export function CoachingReportTab() {
  const { membership } = useAuth();
  const organizationId = membership?.organization_id;

  const { data: stats, isLoading } = useQuery({
    queryKey: ["coaching-stats", organizationId],
    enabled: !!organizationId,
    queryFn: async () => {
      const { data } = await supabase
        .from("coaching_rep_stats" as any)
        .select("*")
        .eq("organization_id", organizationId!)
        .order("calls_30d", { ascending: false });
      return (data ?? []) as unknown as RepStats[];
    },
  });

  const { data: objections } = useQuery({
    queryKey: ["coaching-obj", organizationId],
    enabled: !!organizationId,
    queryFn: async () => {
      const { data } = await supabase
        .from("coaching_rep_objections" as any)
        .select("*")
        .eq("organization_id", organizationId!)
        .order("occurrences", { ascending: false })
        .limit(200);
      return (data ?? []) as unknown as ObjectionRow[];
    },
  });

  const { data: profiles } = useQuery({
    queryKey: ["coaching-profiles", organizationId, (stats ?? []).map(s => s.user_id).join(",")],
    enabled: !!organizationId && !!stats?.length,
    queryFn: async () => {
      const ids = stats!.map(s => s.user_id);
      const { data } = await supabase.from("profiles").select("id, full_name, email").in("id", ids);
      const map: Record<string, { name: string; email: string }> = {};
      (data ?? []).forEach((p: any) => { map[p.id] = { name: p.full_name || p.email || p.id.slice(0,6), email: p.email ?? "" }; });
      return map;
    },
  });

  if (isLoading) {
    return <div className="space-y-3"><Skeleton className="h-8 w-64" /><Skeleton className="h-40 w-full" /></div>;
  }

  return (
    <div className="space-y-5">
      <p className="text-sm text-muted-foreground">
        Pro Vertriebler: Call-Volumen, Score-Wirkung und kritische Einwände der letzten 30 Tage.
      </p>

      <Tabs defaultValue="reps">
        <TabsList>
          <TabsTrigger value="reps">Vertriebler-Performance</TabsTrigger>
          <TabsTrigger value="objections">Einwand-Hotspots</TabsTrigger>
        </TabsList>

        <TabsContent value="reps" className="mt-4">
          <Card className="p-0 overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-xs text-muted-foreground border-b">
                <tr>
                  <th className="text-left p-3">Vertriebler</th>
                  <th className="text-right p-3">Calls / 30T</th>
                  <th className="text-right p-3">Ø Dauer</th>
                  <th className="text-right p-3">Ø Score-Δ</th>
                  <th className="text-right p-3">Positiv</th>
                  <th className="text-right p-3">Negativ</th>
                  <th className="text-right p-3">Letzter Call</th>
                </tr>
              </thead>
              <tbody>
                {(stats ?? []).map((r) => {
                  const p = profiles?.[r.user_id];
                  const delta = Number(r.avg_score_delta ?? 0);
                  return (
                    <tr key={r.user_id} className="border-b last:border-0 hover:bg-muted/30">
                      <td className="p-3">
                        <div className="font-medium">{p?.name ?? r.user_id.slice(0,8)}</div>
                        <div className="text-xs text-muted-foreground">{p?.email}</div>
                      </td>
                      <td className="p-3 text-right tabular-nums">{r.calls_30d}</td>
                      <td className="p-3 text-right tabular-nums">{fmtDur(r.avg_duration_sec)}</td>
                      <td className="p-3 text-right">
                        <ScaleBand scaleKey="coaching_avg_score_delta" value={delta} variant="value" />
                      </td>
                      <td className="p-3 text-right tabular-nums text-emerald-600"><TrendingUp className="inline h-3 w-3" /> {r.positive_calls}</td>
                      <td className="p-3 text-right tabular-nums text-rose-600"><TrendingDown className="inline h-3 w-3" /> {r.negative_calls}</td>
                      <td className="p-3 text-right text-xs text-muted-foreground">
                        {r.last_call_at ? new Date(r.last_call_at).toLocaleDateString("de-DE") : "—"}
                      </td>
                    </tr>
                  );
                })}
                {!stats?.length && (
                  <tr><td colSpan={7} className="p-6 text-center text-muted-foreground">Noch keine analysierten Calls.</td></tr>
                )}
              </tbody>
            </table>
          </Card>
        </TabsContent>

        <TabsContent value="objections" className="mt-4 space-y-4">
          {(stats ?? []).map((r) => {
            const myObj = (objections ?? [])
              .filter(o => o.user_id === r.user_id)
              .sort((a, b) => (b.fail_rate_pct ?? 0) - (a.fail_rate_pct ?? 0))
              .slice(0, 6);
            const p = profiles?.[r.user_id];
            if (!myObj.length) return null;
            return (
              <Card key={r.user_id} className="p-4">
                <div className="flex items-center justify-between mb-3">
                  <div>
                    <div className="font-medium">{p?.name ?? r.user_id.slice(0,8)}</div>
                    <div className="text-xs text-muted-foreground flex items-center gap-1">
                      <Phone className="h-3 w-3" /> {r.calls_30d} Calls / 30T
                    </div>
                  </div>
                </div>
                <div className="space-y-2">
                  {myObj.map((o) => {
                    const fail = o.fail_rate_pct ?? 0;
                    const tone = fail >= 60 ? "destructive" : fail >= 30 ? "default" : "secondary";
                    return (
                      <div key={o.objection_type} className="flex items-center gap-3">
                        <div className="flex-1 min-w-0">
                          <div className="text-sm font-medium truncate">{o.objection_type || "—"}</div>
                          <div className="h-1.5 bg-muted rounded-full mt-1 overflow-hidden">
                            <div
                              className={fail >= 60 ? "h-full bg-rose-500" : fail >= 30 ? "h-full bg-amber-500" : "h-full bg-emerald-500"}
                              style={{ width: `${Math.min(100, fail)}%` }}
                            />
                          </div>
                        </div>
                        <div className="text-xs text-muted-foreground w-24 text-right tabular-nums">
                          {o.occurrences}× · <Badge variant={tone as any}>{fail.toFixed(0)}% Fail</Badge>
                        </div>
                      </div>
                    );
                  })}
                </div>
                {myObj.some(o => (o.fail_rate_pct ?? 0) >= 60) && (
                  <div className="mt-3 flex items-start gap-2 text-xs text-rose-700 bg-rose-50 dark:bg-rose-950/30 p-2 rounded">
                    <AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                    <span>Coaching empfohlen: Top-Einwand kippt überdurchschnittlich oft den Score nach unten.</span>
                  </div>
                )}
                {myObj.every(o => (o.fail_rate_pct ?? 0) < 25) && (
                  <div className="mt-3 flex items-start gap-2 text-xs text-emerald-700 bg-emerald-50 dark:bg-emerald-950/30 p-2 rounded">
                    <Trophy className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                    <span>Stark: Einwände werden überwiegend gehalten.</span>
                  </div>
                )}
              </Card>
            );
          })}
          {!objections?.length && (
            <Card className="p-6 text-center text-muted-foreground text-sm">Noch keine Einwand-Daten in den letzten 30 Tagen.</Card>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
