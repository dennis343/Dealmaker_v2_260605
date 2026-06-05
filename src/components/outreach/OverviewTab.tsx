// Manager Overview tab — light implementation: today's outcomes + active calls.
import { useQuery } from "@tanstack/react-query";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { Phone, Bot, Clock } from "lucide-react";
import { CALL_OUTCOMES } from "./CallOutcomePicker";

export function OverviewTab() {
  const { membership } = useAuth();
  const orgId = membership?.organization_id;
  const startOfDay = new Date(); startOfDay.setHours(0, 0, 0, 0);

  const { data: outcomesToday } = useQuery({
    queryKey: ["outreach-outcomes-today", orgId],
    enabled: !!orgId,
    queryFn: async () => {
      const { data } = await supabase.from("telephony_calls")
        .select("call_outcome").eq("organization_id", orgId!)
        .not("call_outcome", "is", null)
        .gte("outcome_set_at", startOfDay.toISOString());
      const counts: Record<string, number> = {};
      for (const r of data ?? []) counts[r.call_outcome!] = (counts[r.call_outcome!] ?? 0) + 1;
      return counts;
    },
  });

  const { data: activeTwilio } = useQuery({
    queryKey: ["active-twilio-calls", orgId],
    enabled: !!orgId, refetchInterval: 5000,
    queryFn: async () => (await supabase.from("telephony_calls")
      .select("id,user_id,to_number,status,initiated_at")
      .eq("organization_id", orgId!)
      .in("status", ["initiated","ringing","answered"])
      .order("initiated_at", { ascending: false })).data ?? [],
  });

  const { data: activeFonio } = useQuery({
    queryKey: ["active-fonio-calls", orgId],
    enabled: !!orgId, refetchInterval: 5000,
    queryFn: async () => (await supabase.from("fonio_call_logs")
      .select("id,to_number,status,started_at")
      .eq("organization_id", orgId!)
      .in("status", ["queued","ringing","answered"])
      .order("started_at", { ascending: false })).data ?? [],
  });

  const { data: dueToday } = useQuery({
    queryKey: ["due-outreach-today", orgId],
    enabled: !!orgId,
    queryFn: async () => {
      const end = new Date(); end.setHours(23,59,59,999);
      const { count } = await supabase.from("outreach_campaign_contacts")
        .select("id, outreach_campaigns!inner(organization_id, status)", { count: "exact", head: true })
        .lte("next_attempt_at", end.toISOString())
        .not("next_attempt_at", "is", null)
        .in("status", ["pending", "reached"])
        .eq("outreach_campaigns.organization_id", orgId!)
        .eq("outreach_campaigns.status", "active");
      return count ?? 0;
    },
  });

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <Card className="p-4">
          <div className="flex items-center gap-2 text-sm text-muted-foreground"><Phone className="h-4 w-4" /> Aktive menschliche Anrufe</div>
          <div className="text-3xl font-mono mt-1">{activeTwilio?.length ?? 0}</div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center gap-2 text-sm text-muted-foreground"><Bot className="h-4 w-4" /> Aktive KI-Anrufe</div>
          <div className="text-3xl font-mono mt-1">{activeFonio?.length ?? 0}</div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center gap-2 text-sm text-muted-foreground"><Clock className="h-4 w-4" /> Fällig heute</div>
          <div className="text-3xl font-mono mt-1">{dueToday ?? 0}</div>
        </Card>
      </div>

      <Card className="p-4">
        <h3 className="font-medium mb-3">Anruf-Ergebnisse heute</h3>
        {!outcomesToday || Object.keys(outcomesToday).length === 0 ? (
          <p className="text-sm text-muted-foreground">Noch keine Ergebnisse heute.</p>
        ) : (
          <div className="space-y-2">
            {CALL_OUTCOMES.map(o => {
              const n = outcomesToday[o.key] ?? 0;
              if (n === 0) return null;
              const total = Object.values(outcomesToday).reduce((a, b) => a + b, 0);
              const pct = total ? (n / total) * 100 : 0;
              return (
                <div key={o.key} className="space-y-1">
                  <div className="flex items-center justify-between text-sm">
                    <span>{o.icon} {o.label}</span>
                    <span className="text-muted-foreground tabular-nums">{n}</span>
                  </div>
                  <div className="h-1.5 bg-muted rounded">
                    <div className="h-full bg-primary rounded" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {(activeTwilio?.length || activeFonio?.length) ? (
        <Card className="p-4">
          <h3 className="font-medium mb-3">Live-Calls</h3>
          <ul className="space-y-1.5 text-sm">
            {activeTwilio?.map(c => (
              <li key={c.id} className="flex items-center gap-2"><Phone className="h-3.5 w-3.5" /> {c.to_number ?? "—"} <Badge variant="outline" className="text-xs">{c.status}</Badge></li>
            ))}
            {activeFonio?.map(c => (
              <li key={c.id} className="flex items-center gap-2"><Bot className="h-3.5 w-3.5" /> {c.to_number ?? "—"} <Badge variant="secondary" className="text-xs">{c.status}</Badge></li>
            ))}
          </ul>
        </Card>
      ) : null}
    </div>
  );
}
