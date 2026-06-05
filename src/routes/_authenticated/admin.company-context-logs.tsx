import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useAuth } from "@/lib/auth";
import { listCompanyContextCrawlLogs } from "@/lib/company-context-logs.functions";
import { Globe, CheckCircle2, XCircle, RefreshCcw } from "lucide-react";

export const Route = createFileRoute("/_authenticated/admin/company-context-logs")({
  component: CompanyContextLogsPage,
});

function fmt(ts: string | null | undefined) {
  if (!ts) return "—";
  try { return new Date(ts).toLocaleString("de-DE"); } catch { return ts; }
}

function CompanyContextLogsPage() {
  const { hasPermission } = useAuth();
  const fn = useServerFn(listCompanyContextCrawlLogs);
  const [onlyErrors, setOnlyErrors] = useState(false);

  const { data, isLoading, refetch, isRefetching } = useQuery({
    queryKey: ["company-context-logs", onlyErrors],
    queryFn: () => fn({ data: { only_errors: onlyErrors, limit: 200 } }),
  });

  if (!hasPermission("manage_system_settings")) {
    return <div className="p-6 text-sm text-muted-foreground">Keine Berechtigung.</div>;
  }

  const rows = data?.rows ?? [];

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h2 className="font-serif text-2xl flex items-center gap-2">
            <Globe className="h-6 w-6" /> Firmen-Website-Recherchen (Audit)
          </h2>
          <p className="text-sm text-muted-foreground mt-1 max-w-2xl">
            Lückenloser Nachweis aller serverseitig abgerufenen Unternehmenswebsites
            (z. B. aus dem KI-Sparring „Unternehmenswebsite") — wer, wann, welche URL,
            Ergebnis oder Fehler. Datenherkunft für die KI-Kontexte ist damit nachprüfbar.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <label className="flex items-center gap-2 text-sm">
            <Switch checked={onlyErrors} onCheckedChange={setOnlyErrors} />
            Nur Fehler
          </label>
          <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isRefetching}>
            <RefreshCcw className={`h-4 w-4 mr-1 ${isRefetching ? "animate-spin" : ""}`} />
            Aktualisieren
          </Button>
        </div>
      </div>

      <Card className="p-0 overflow-hidden">
        {isLoading ? (
          <div className="p-6 text-sm text-muted-foreground">Lädt …</div>
        ) : rows.length === 0 ? (
          <div className="p-6 text-sm text-muted-foreground">
            Keine Recherchen erfasst{onlyErrors ? " (mit Filter \u201eNur Fehler\u201c)" : ""}.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-xs uppercase tracking-wider">
                <tr>
                  <th className="text-left px-3 py-2">Zeit</th>
                  <th className="text-left px-3 py-2">Nutzer</th>
                  <th className="text-left px-3 py-2">URL</th>
                  <th className="text-left px-3 py-2">Status</th>
                  <th className="text-right px-3 py-2">Zeichen</th>
                  <th className="text-right px-3 py-2">Dauer</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r: any) => (
                  <tr key={r.id} className="border-t border-border align-top">
                    <td className="px-3 py-2 whitespace-nowrap text-xs">{fmt(r.created_at)}</td>
                    <td className="px-3 py-2">
                      <div className="text-xs font-medium">{r.actor_name ?? "—"}</div>
                      <div className="text-[11px] text-muted-foreground">{r.actor_email ?? r.user_id ?? "—"}</div>
                    </td>
                    <td className="px-3 py-2">
                      <a
                        href={r.final_url ?? r.requested_url}
                        target="_blank"
                        rel="noreferrer"
                        className="text-xs underline break-all"
                      >
                        {r.requested_url}
                      </a>
                      {r.final_url && r.final_url !== r.requested_url && (
                        <div className="text-[11px] text-muted-foreground break-all">
                          → {r.final_url}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      {r.ok ? (
                        <Badge variant="default" className="gap-1">
                          <CheckCircle2 className="h-3 w-3" />
                          OK {r.status_code ? `(${r.status_code})` : ""}
                        </Badge>
                      ) : (
                        <Badge variant="destructive" className="gap-1">
                          <XCircle className="h-3 w-3" />
                          {r.status_code ? `HTTP ${r.status_code}` : "Fehler"}
                        </Badge>
                      )}
                      {r.error && (
                        <div className="text-[11px] text-destructive mt-1 max-w-xs">{r.error}</div>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right text-xs">{r.context_chars ?? "—"}</td>
                    <td className="px-3 py-2 text-right text-xs">{r.duration_ms != null ? `${r.duration_ms} ms` : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
