import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { formatDistanceToNow } from "date-fns";
import { de } from "date-fns/locale";

export const Route = createFileRoute("/_authenticated/admin/modules")({ component: Modules });

const COLOR: Record<string, string> = {
  healthy: "bg-emerald-500", warning: "bg-amber-500", critical: "bg-destructive",
  disabled: "bg-muted-foreground", unknown: "bg-muted-foreground",
};

function Modules() {
  const { membership } = useAuth();
  const orgId = membership?.organization_id;
  const qc = useQueryClient();
  const { data, isFetching } = useQuery({
    queryKey: ["modules", orgId],
    queryFn: async () => (await supabase.from("module_status").select("*").order("module_name")).data ?? [],
    refetchInterval: 30_000,
  });

  const refresh = async () => {
    if (!orgId) return;
    const { error } = await supabase.rpc("refresh_module_status", { _org_id: orgId });
    if (error) toast.error(error.message); else toast.success("Status aktualisiert");
    qc.invalidateQueries({ queryKey: ["modules"] });
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-serif text-xl">Modulüberwachung</h2>
          <p className="text-xs text-muted-foreground">Auto-Refresh alle 30s · Status aus Live-Signalen</p>
        </div>
        <Button variant="outline" size="sm" onClick={refresh} disabled={isFetching}>
          <RefreshCw className={`h-4 w-4 mr-2 ${isFetching ? "animate-spin" : ""}`} /> Status neu berechnen
        </Button>
      </div>
      {data?.map((m: any) => (
        <Card key={m.id} className="p-4 flex items-center gap-4">
          <div className={`h-3 w-3 rounded-full ${COLOR[m.status] ?? "bg-muted-foreground"}`} />
          <div className="flex-1">
            <div className="font-medium">{m.module_name}</div>
            <div className="text-xs text-muted-foreground">
              {m.module_key}
              {m.last_event_at && <> · zuletzt {formatDistanceToNow(new Date(m.last_event_at), { addSuffix: true, locale: de })}</>}
              {m.last_error_message && <> · Fehler: {m.last_error_message}</>}
            </div>
          </div>
          <Badge variant={m.enabled ? "default" : "outline"}>{m.enabled ? "aktiv" : "deaktiviert"}</Badge>
          <Badge variant="secondary">{m.status}</Badge>
        </Card>
      ))}
    </div>
  );
}
