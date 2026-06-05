import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { PhoneOff, AlertTriangle } from "lucide-react";
import { listCallBlockEvents } from "@/lib/call-audit.functions";

export const Route = createFileRoute("/_authenticated/admin/call-blocks")({ component: CallBlocksPage });

function CallBlocksPage() {
  const fetchRows = useServerFn(listCallBlockEvents);
  const { data, isLoading } = useQuery({
    queryKey: ["admin", "call-block-events"],
    queryFn: () => fetchRows(),
    refetchInterval: 30_000,
  });
  const rows: any[] = (data as any)?.rows ?? [];

  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-serif text-xl flex items-center gap-2">
          <PhoneOff className="h-5 w-5 text-primary" /> Blockierte Anrufe
        </h2>
        <p className="text-sm text-muted-foreground mt-1 max-w-2xl">
          Protokoll aller Anrufe, die wegen fehlender oder inaktiver Telefonie-API nicht starten konnten.
          Mit Audit-Recht siehst du alle Org-Mitglieder, sonst nur die eigenen Versuche.
          API aktivieren unter <Link to="/admin/telephony" className="underline">Administration → Telefonie</Link>.
        </p>
      </div>

      <Card className="p-4">
        {isLoading ? (
          <p className="text-sm text-muted-foreground">Wird geladen …</p>
        ) : rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Keine blockierten Anrufe protokolliert. Sehr gut – die Telefonie-Anbindung läuft sauber.
          </p>
        ) : (
          <>
            {/* Mobile: card list */}
            <div className="sm:hidden space-y-2">
              {rows.map(r => (
                <div key={r.id} className="rounded-md border p-3 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-xs text-muted-foreground">
                      {new Date(r.created_at).toLocaleString("de-DE", { timeZone: "Europe/Berlin" })} MESZ
                    </div>
                    <Badge variant={r.reason === "central_pending_api" ? "outline" : "destructive"} className="text-[10px] shrink-0">
                      <AlertTriangle className="h-3 w-3 mr-1" />
                      {r.reason === "central_pending_api" ? "API noch nicht aktiv" : r.reason}
                    </Badge>
                  </div>
                  <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px]">
                    <div>
                      <div className="text-muted-foreground">Zentrale Nr.</div>
                      <div className="truncate">{r.central_label || r.central_number || "–"}</div>
                    </div>
                    <div>
                      <div className="text-muted-foreground">API aktiv</div>
                      <div>{r.central_api_active ? "ja" : "nein"}</div>
                    </div>
                    <div className="col-span-2">
                      <div className="text-muted-foreground">Seite</div>
                      <div className="font-mono truncate">{r.page_path ?? "–"}</div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
            {/* Desktop: table */}
            <div className="hidden sm:block overflow-x-auto -mx-4 sm:mx-0">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs uppercase tracking-wider text-muted-foreground border-b">
                    <th className="px-3 py-2">Zeitpunkt</th>
                    <th className="px-3 py-2">Grund</th>
                    <th className="px-3 py-2">Zentrale Nummer</th>
                    <th className="px-3 py-2">API aktiv</th>
                    <th className="px-3 py-2">Seite</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(r => (
                    <tr key={r.id} className="border-b last:border-0">
                      <td className="px-3 py-2 whitespace-nowrap text-xs">
                        {new Date(r.created_at).toLocaleString("de-DE", { timeZone: "Europe/Berlin" })} MESZ
                      </td>
                      <td className="px-3 py-2">
                        <Badge variant={r.reason === "central_pending_api" ? "outline" : "destructive"} className="text-[10px]">
                          <AlertTriangle className="h-3 w-3 mr-1" />
                          {r.reason === "central_pending_api" ? "Zentral. Nr. – API noch nicht aktiv" : r.reason}
                        </Badge>
                      </td>
                      <td className="px-3 py-2 text-xs">
                        {r.central_label || r.central_number || <span className="text-muted-foreground">–</span>}
                      </td>
                      <td className="px-3 py-2 text-xs">
                        {r.central_api_active ? "ja" : "nein"}
                      </td>
                      <td className="px-3 py-2 font-mono text-[11px]">{r.page_path ?? "–"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Card>
    </div>
  );
}
