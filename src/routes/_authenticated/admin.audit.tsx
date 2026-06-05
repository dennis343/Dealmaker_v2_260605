import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { useAuth } from "@/lib/auth";

export const Route = createFileRoute("/_authenticated/admin/audit")({ component: Audit });

function Audit() {
  const { hasPermission } = useAuth();
  const { data } = useQuery({
    queryKey: ["audit"],
    queryFn: async () => (await supabase.from("audit_logs").select("*").order("created_at", { ascending: false }).limit(200)).data ?? [],
    enabled: hasPermission("view_audit_logs"),
  });
  if (!hasPermission("view_audit_logs")) return <Card className="p-6"><p className="text-sm">Keine Berechtigung für Audit-Logs.</p></Card>;
  return (
    <Card>
      <table className="w-full text-sm">
        <thead className="bg-muted/50 text-xs uppercase text-muted-foreground"><tr>
          <th className="text-left p-3">Zeit</th><th className="text-left p-3">Aktion</th>
          <th className="text-left p-3">Entity</th><th className="text-left p-3">Akteur</th>
        </tr></thead>
        <tbody>
          {data?.map((a: any) => (
            <tr key={a.id} className="border-t">
              <td className="p-3 text-muted-foreground">{new Date(a.created_at).toLocaleString("de-DE")}</td>
              <td className="p-3 font-mono text-xs">{a.action}</td>
              <td className="p-3">{a.entity_type}</td>
              <td className="p-3 text-muted-foreground text-xs">{a.actor_user_id ?? "system"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}
