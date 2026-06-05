// Dashboard tile: recent KI handovers from Fonio (qualified_transfer events).
// Shows tasks created by the Fonio webhook with priority=critical and type=call.
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { Zap } from "lucide-react";

export function KiHandoverCard() {
  const { membership } = useAuth();
  const orgId = membership?.organization_id;

  const { data: handovers } = useQuery({
    queryKey: ["ki-handovers-card", orgId],
    enabled: !!orgId,
    refetchInterval: 30_000,
    queryFn: async () => {
      const since = new Date(Date.now() - 1000 * 60 * 60 * 48).toISOString();
      const { data } = await supabase.from("tasks")
        .select("id, title, ai_reason, case_id, created_at, status, deals:case_id(contact:contact_id(first_name, last_name))")
        .eq("organization_id", orgId!)
        .eq("type", "call")
        .eq("priority", "critical")
        .eq("auto_generated", true)
        .gte("created_at", since)
        .order("created_at", { ascending: false })
        .limit(6);
      return data ?? [];
    },
  });

  if (!handovers || handovers.length === 0) return null;

  return (
    <Card className="p-5 border-primary/40 bg-gradient-to-br from-primary/5 to-transparent">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <Zap className="h-5 w-5 text-primary" />
          <h2 className="font-serif text-lg">⚡ KI-Übergaben</h2>
          <Badge variant="default" className="ml-1">{handovers.length}</Badge>
        </div>
        <span className="text-xs text-muted-foreground">letzte 48h</span>
      </div>
      <ul className="divide-y divide-border">
        {handovers.map((t: any) => {
          const c = t.deals?.contact;
          const name = c ? `${c.first_name ?? ""} ${c.last_name ?? ""}`.trim() : "Lead";
          return (
            <li key={t.id} className="py-2.5 flex items-start justify-between gap-3 text-sm">
              <div className="min-w-0 flex-1">
                <p className="font-medium truncate">{name || t.title}</p>
                {t.ai_reason && <p className="text-xs text-muted-foreground line-clamp-2 mt-0.5">{t.ai_reason}</p>}
                <p className="text-[10px] text-muted-foreground mt-1">
                  {new Date(t.created_at).toLocaleString("de-DE", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}
                  {t.status !== "open" && <> · {t.status}</>}
                </p>
              </div>
              {t.case_id && (
                <Button asChild size="sm" variant="default" className="shrink-0">
                  <Link to="/leads/$id" params={{ id: t.case_id }}>Übernehmen</Link>
                </Button>
              )}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
