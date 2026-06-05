import { createFileRoute, Link, useSearch } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getCampaignDrill } from "@/lib/marketing-analytics.functions";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ChevronRight, ChevronDown, Home, Download } from "lucide-react";
import { downloadCSV } from "@/lib/csv";

type CampaignSearch = { source?: string; campaign?: string };

export const Route = createFileRoute("/_authenticated/analytics/campaigns")({
  validateSearch: (raw: Record<string, unknown>): CampaignSearch => ({
    source: typeof raw.source === "string" && raw.source.length > 0 ? raw.source : undefined,
    campaign: typeof raw.campaign === "string" && raw.campaign.length > 0 ? raw.campaign : undefined,
  }),
  component: CampaignsPage,
});

function fmtEur(n: number | null | undefined) {
  if (n == null) return "—";
  return new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(n);
}

function CampaignsPage() {
  const search = Route.useSearch();
  const { days } = useSearch({ from: "/_authenticated/analytics" });
  const navigate = Route.useNavigate();
  const fn = useServerFn(getCampaignDrill);
  const { data, isLoading, isError, error } = useQuery({
    queryKey: ["analytics-campaigns", days, search.source ?? null, search.campaign ?? null],
    queryFn: () => fn({ data: { days, source: search.source, campaign: search.campaign } }),
  });

  const levelLabel = data?.level === "source" ? "Quelle" : data?.level === "campaign" ? "Kampagne" : "Creative / Term";
  const nextHeader = data?.level === "source" ? "Quelle" : data?.level === "campaign" ? "Kampagne" : "Creative";

  const drillTo = (key: string) => {
    if (data?.level === "source") {
      navigate({ search: (s: CampaignSearch) => ({ ...s, source: key === "(direct)" ? undefined : key, campaign: undefined }) });
    } else if (data?.level === "campaign") {
      navigate({ search: (s: CampaignSearch) => ({ ...s, campaign: key === "(none)" ? undefined : key }) });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-1 text-sm">
          <button className="inline-flex items-center gap-1 hover:underline"
            onClick={() => navigate({ search: () => ({}) })}>
            <Home className="h-3.5 w-3.5" /> Alle Quellen
          </button>
          {search.source && <>
            <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
            <button className="hover:underline"
              onClick={() => navigate({ search: (s: CampaignSearch) => ({ source: s.source }) })}>
              {search.source}
            </button>
          </>}
          {search.campaign && <>
            <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
            <span>{search.campaign}</span>
          </>}
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" className="h-7 px-2 text-xs gap-1"
            disabled={!data || data.rows.length === 0}
            onClick={() => {
              if (!data) return;
              const rows: (string | number | null)[][] = [
                [nextHeader, "Leads", "Qualified", "Termine", "Won", "Conv L→W %", "Spend EUR", "CPL", "CPW"],
                ...data.rows.map(r => [r.key, r.leads, r.qualified, r.appts, r.won,
                  r.convLW == null ? "" : Number(r.convLW.toFixed(1)),
                  r.spendEur ?? "", r.cpl ?? "", r.cpw ?? ""]),
              ];
              const scope = [search.source, search.campaign].filter(Boolean).join("_") || "all";
              downloadCSV(`marketing-campaigns_${data.level}_${scope}_${days}d.csv`, rows);
            }}>
            <Download className="h-3.5 w-3.5" /> CSV
          </Button>
        </div>
      </div>

      <div>
        <h2 className="text-lg font-medium">Kampagnen — Aufschlüsselung nach {levelLabel}</h2>
        <p className="text-sm text-muted-foreground mt-0.5">Klicke eine Zeile an, um eine Stufe tiefer zu drillen (Quelle → Kampagne → Creative).</p>
      </div>

      {isError && <Card><CardContent className="p-4 text-sm text-red-600">{(error as Error)?.message}</CardContent></Card>}
      {isLoading && <Skeleton className="h-64" />}

      {data && (
        <Card>
          <CardContent className="p-0">
            {data.rows.length === 0 ? (
              <div className="p-8 text-sm text-muted-foreground text-center">Noch keine Daten — warte auf ersten Webhook-Eingang.</div>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{nextHeader}</TableHead>
                      <TableHead className="text-right">Leads</TableHead>
                      <TableHead className="text-right">Qual.</TableHead>
                      <TableHead className="text-right">Termine</TableHead>
                      <TableHead className="text-right">Won</TableHead>
                      <TableHead className="text-right">Conv L→W</TableHead>
                      <TableHead className="text-right">Spend</TableHead>
                      <TableHead className="text-right">CPL</TableHead>
                      <TableHead className="text-right">CPW</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.rows.map((r) => {
                      const drillable = data.level !== "content";
                      return (
                        <TableRow key={r.key}
                          className={drillable ? "cursor-pointer hover:bg-muted/50 group" : ""}
                          onClick={() => drillable && drillTo(r.key)}>
                          <TableCell className="font-medium">
                            <span className="inline-flex items-center gap-1.5">
                              {r.key}
                              {drillable && (
                                <ChevronDown
                                  aria-hidden
                                  className="h-3.5 w-3.5 text-muted-foreground/70 transition-transform group-hover:text-foreground group-hover:translate-y-0.5"
                                />
                              )}
                            </span>
                          </TableCell>
                          <TableCell className="text-right tabular-nums">{r.leads}</TableCell>
                          <TableCell className="text-right tabular-nums">{r.qualified}</TableCell>
                          <TableCell className="text-right tabular-nums">{r.appts}</TableCell>
                          <TableCell className="text-right tabular-nums">{r.won}</TableCell>
                          <TableCell className="text-right tabular-nums">{r.convLW == null ? "—" : `${r.convLW.toFixed(1).replace(".", ",")}%`}</TableCell>
                          <TableCell className="text-right tabular-nums">{fmtEur(r.spendEur)}</TableCell>
                          <TableCell className="text-right tabular-nums">{fmtEur(r.cpl)}</TableCell>
                          <TableCell className="text-right tabular-nums">{fmtEur(r.cpw)}</TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}
            <div className="px-4 py-2 text-xs text-muted-foreground border-t flex justify-between">
              <Link to="/admin/marketing-integrations" className="hover:underline">Spend manuell pflegen</Link>
              <span>Spend gesamt im Scope: <span className="font-medium text-foreground">{fmtEur(data.totalSpendInScope)}</span></span>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
