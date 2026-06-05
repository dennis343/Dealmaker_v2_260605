// Dashboard tile: due outreach campaign contacts (today and earlier).
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { PhoneCall } from "lucide-react";

export function DueOutreachCallsCard() {
  const { membership, user } = useAuth();
  const orgId = membership?.organization_id;
  const userId = user?.id;

  const { data: due } = useQuery({
    queryKey: ["due-outreach-card", orgId, userId],
    enabled: !!orgId && !!userId,
    queryFn: async () => {
      const end = new Date(); end.setHours(23, 59, 59, 999);
      const { data } = await supabase.from("outreach_campaign_contacts")
        .select("id, deal_id, next_attempt_at, attempts, assigned_to, outreach_campaigns!inner(name, organization_id, status)")
        .in("status", ["pending", "reached"])
        .not("next_attempt_at", "is", null)
        .lte("next_attempt_at", end.toISOString())
        .eq("outreach_campaigns.organization_id", orgId!)
        .eq("outreach_campaigns.status", "active")
        .or(`assigned_to.eq.${userId},assigned_to.is.null`)
        .order("next_attempt_at", { ascending: true })
        .limit(8);
      return data ?? [];
    },
  });

  if (!due) return null;

  return (
    <Card className="p-5">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <PhoneCall className="h-5 w-5 text-primary" />
          <h2 className="font-serif text-lg">Fällige Outreach-Anrufe</h2>
        </div>
        <Link to="/power-dialer" className="text-xs text-muted-foreground hover:text-foreground">Power Dialer öffnen →</Link>
      </div>
      {due.length === 0 ? (
        <p className="text-sm text-muted-foreground py-4 text-center">Nichts fällig — gut gespielt.</p>
      ) : (
        <ul className="divide-y divide-border">
          {due.map((c: any) => (
            <li key={c.id} className="py-2 flex items-center justify-between gap-2 text-sm">
              <div className="min-w-0 flex-1">
                <p className="truncate">{c.outreach_campaigns?.name ?? "Kampagne"}</p>
                <p className="text-xs text-muted-foreground">
                  {c.next_attempt_at ? new Date(c.next_attempt_at).toLocaleString("de-DE", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—"}
                  {c.attempts > 0 && <> · Versuch {c.attempts + 1}</>}
                </p>
              </div>
              <Badge variant="outline" className="shrink-0">offen</Badge>
              <Button asChild size="sm" variant="ghost">
                <Link to="/leads/$id" params={{ id: c.deal_id }}>Anrufen</Link>
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
