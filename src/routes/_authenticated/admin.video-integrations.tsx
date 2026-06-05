import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { listOrgVideoIntegrations } from "@/lib/video-integrations.functions";

export const Route = createFileRoute("/_authenticated/admin/video-integrations")({
  component: Page,
  head: () => ({ meta: [{ title: "Video-Dienste – Admin" }] }),
});

function Page() {
  const list = useServerFn(listOrgVideoIntegrations);
  const { data, isLoading } = useQuery({ queryKey: ["admin-video-integrations"], queryFn: () => list() });
  const rows: any[] = data?.rows ?? [];

  return (
    <div className="space-y-4">
      <Card className="p-6">
        <h2 className="font-serif text-xl">Video-Dienste der Organisation</h2>
        <p className="text-sm text-muted-foreground mt-2">
          Übersicht über alle persönlichen Videodienst-Verbindungen deiner Nutzer. Tokens und Meeting-Inhalte sind hier
          nicht sichtbar – nur Status, Eigentümer und letzter Fehler.
        </p>
      </Card>
      <Card className="p-0 overflow-hidden">
        {isLoading ? (
          <div className="p-6 text-sm text-muted-foreground">Lade...</div>
        ) : rows.length === 0 ? (
          <div className="p-6 text-sm text-muted-foreground">Bisher keine Verbindungen.</div>
        ) : (
          <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Nutzer</TableHead>
                <TableHead>Dienst</TableHead>
                <TableHead>Konto</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Standard</TableHead>
                <TableHead>Letzte Prüfung</TableHead>
                <TableHead>Letzter Fehler</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.id}>
                  <TableCell>{r.user?.full_name ?? r.user?.email ?? r.user_id}</TableCell>
                  <TableCell>{r.provider}</TableCell>
                  <TableCell>{r.account_email ?? "—"}</TableCell>
                  <TableCell>
                    <Badge variant={r.status === "active" ? "default" : "destructive"}>{r.status}</Badge>
                  </TableCell>
                  <TableCell>{r.is_default ? "✓" : ""}</TableCell>
                  <TableCell className="text-xs">{r.last_checked_at ? new Date(r.last_checked_at).toLocaleString("de-DE") : "—"}</TableCell>
                  <TableCell className="text-xs text-destructive">{r.last_error ?? ""}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          </div>
        )}
      </Card>
    </div>
  );
}
