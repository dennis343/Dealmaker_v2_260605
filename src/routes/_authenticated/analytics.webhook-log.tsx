import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertTriangle, Bell, Check, Info } from "lucide-react";
import { toast } from "sonner";
import { listWebhookLog, listOpenAlerts, resolveAlert } from "@/lib/marketing-analytics.functions";

export const Route = createFileRoute("/_authenticated/analytics/webhook-log")({
  component: WebhookLogPage,
});

function WebhookLogPage() {
  const fetchLog = useServerFn(listWebhookLog);
  const fetchAlerts = useServerFn(listOpenAlerts);
  const resolveFn = useServerFn(resolveAlert);
  const qc = useQueryClient();
  const [statusFilter, setStatusFilter] = useState<"all" | "success" | "error">("all");
  const [open, setOpen] = useState<any | null>(null);
  const q = useQuery({
    queryKey: ["webhook-log", statusFilter],
    queryFn: () => fetchLog({ data: { statusFilter, limit: 200 } }),
    refetchInterval: 30_000,
  });
  const alerts = useQuery({
    queryKey: ["analytics-alerts"],
    queryFn: () => fetchAlerts(),
    refetchInterval: 60_000,
  });

  const onResolve = async (id: string) => {
    try {
      await resolveFn({ data: { id } });
      toast.success("Alert geschlossen");
      await qc.invalidateQueries({ queryKey: ["analytics-alerts"] });
    } catch (e: any) {
      toast.error("Konnte Alert nicht schließen", { description: e?.message ?? String(e) });
    }
  };

  return (
    <div className="space-y-4">
      {(alerts.data?.alerts ?? []).length > 0 && (
        <Card className="border-amber-300 bg-amber-50/40">
          <CardContent className="p-4 space-y-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-amber-800">
              <Bell className="h-4 w-4" /> Aktive Marketing-Alerts ({alerts.data?.alerts.length})
            </div>
            <ul className="space-y-1.5">
              {alerts.data?.alerts.map((a: any) => (
                <li key={a.id} className="flex items-start justify-between gap-3 text-sm">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className={`h-4 w-4 mt-0.5 shrink-0 ${a.severity === "error" ? "text-red-600" : "text-amber-600"}`} />
                    <div>
                      <div className="font-medium">{a.message}</div>
                      <div className="text-[11px] text-muted-foreground">
                        {a.kind} · {new Date(a.created_at).toLocaleString("de-DE")}
                      </div>
                    </div>
                  </div>
                  <Button variant="ghost" size="sm" onClick={() => onResolve(a.id)} className="h-7 text-xs">
                    <Check className="h-3 w-3 mr-1" /> erledigt
                  </Button>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      <div className="flex items-center justify-between">
        <h2 className="font-serif text-xl">Webhook-Eingang</h2>
        <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v as any)}>
          <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Alle</SelectItem>
            <SelectItem value="success">Nur Erfolge</SelectItem>
            <SelectItem value="error">Nur Fehler</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <Card>
        <CardContent className="p-0">
          {q.isLoading ? (
            <div className="p-4 space-y-2">{[0,1,2,3].map(i => <Skeleton key={i} className="h-10" />)}</div>
          ) : (q.data?.entries.length ?? 0) === 0 ? (
            <div className="p-8 text-center text-sm text-muted-foreground">
              Noch keine Daten – warte auf ersten Webhook-Eingang.
            </div>
          ) : (
            <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Zeitpunkt</TableHead>
                  <TableHead>Typ</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Hinweis</TableHead>
                  <TableHead></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {q.data?.entries.map((e: any) => {
                  const unmapped: string[] = Array.isArray(e.unmapped_fields) ? e.unmapped_fields : [];
                  return (
                    <TableRow key={e.id}>
                      <TableCell className="font-mono text-xs">{new Date(e.received_at).toLocaleString("de-DE")}</TableCell>
                      <TableCell><Badge variant="outline">{e.payload_type ?? "—"}</Badge></TableCell>
                      <TableCell>
                        {e.status === "success"
                          ? <Badge className="bg-emerald-600 hover:bg-emerald-600">OK</Badge>
                          : <Badge variant="destructive">Fehler</Badge>}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground max-w-md truncate">
                        {e.error_msg
                          ? <span className="text-destructive">{e.error_msg}</span>
                          : unmapped.length > 0
                            ? <span className="inline-flex items-center gap-1 text-amber-700">
                                <Info className="h-3 w-3" /> {unmapped.length} Feld(er) gespeichert, noch unverknüpft
                              </span>
                            : <span className="text-emerald-700">vollständig verknüpft</span>}
                      </TableCell>
                      <TableCell><Button variant="ghost" size="sm" onClick={() => setOpen(e)}>Details</Button></TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={!!open} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader><DialogTitle>Webhook-Detail</DialogTitle></DialogHeader>
          {open && (
            <div className="space-y-3 text-xs">
              <div><span className="text-muted-foreground">Empfangen:</span> {new Date(open.received_at).toLocaleString("de-DE")}</div>
              {open.error_msg && <div className="text-destructive">Fehler: {open.error_msg}</div>}
              {open.note && (
                <div className="rounded-md border border-amber-300 bg-amber-50/60 p-3 text-amber-900 flex gap-2">
                  <Info className="h-4 w-4 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-medium mb-1">Pass-through-Hinweis</div>
                    <div>{open.note}</div>
                    <div className="mt-1 text-amber-800/80">
                      Die Daten sind vollständig in <code>raw_payload</code> persistiert und stehen
                      jederzeit zur Verfügung – sie werden nur noch nicht automatisch in eine eigene
                      Spalte geschrieben oder ausgewertet.
                    </div>
                  </div>
                </div>
              )}
              {Array.isArray(open.unmapped_fields) && open.unmapped_fields.length > 0 && (
                <div>
                  <div className="text-muted-foreground mb-1">Unverknüpfte Felder</div>
                  <div className="flex flex-wrap gap-1">
                    {open.unmapped_fields.map((k: string) => (
                      <Badge key={k} variant="outline" className="font-mono">{k}</Badge>
                    ))}
                  </div>
                </div>
              )}
              <pre className="bg-muted p-3 rounded max-h-96 overflow-auto font-mono">{JSON.stringify(open.raw_payload, null, 2)}</pre>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
