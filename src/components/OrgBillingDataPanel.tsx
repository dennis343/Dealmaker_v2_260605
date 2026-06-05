import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ExternalLink, FileText, Loader2, RefreshCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { getOrgBillingData } from "@/lib/payments.functions";
import { getStripeEnvironment } from "@/lib/stripe";

const PLAN_LABEL: Record<string, string> = {
  core_starter_monthly: "Starter (Monat)",
  core_starter_annual: "Starter (Jahr)",
  core_pro_monthly: "Pro (Monat)",
  core_pro_annual: "Pro (Jahr)",
  core_scale_monthly: "Scale (Monat)",
  core_scale_annual: "Scale (Jahr)",
  marketing_analytics_basis_flat: "Marketing Analytics · Basis (Flat)",
  marketing_analytics_basis_overage: "Marketing Analytics · Basis (Overage)",
  marketing_analytics_erweitert_flat: "Marketing Analytics · Erweitert (Flat)",
  marketing_analytics_erweitert_overage: "Marketing Analytics · Erweitert (Overage)",
  marketing_analytics_voll_flat: "Marketing Analytics · Voll (Flat)",
  marketing_analytics_voll_overage: "Marketing Analytics · Voll (Overage)",
  call_intelligence_basis_flat: "Call-Coach · Basis (Flat)",
  call_intelligence_erweitert_flat: "Call-Coach · Erweitert (Flat)",
  call_intelligence_voll_flat: "Call-Coach · Voll (Flat)",
};

function planLabel(plan: string | null): string {
  if (!plan) return "—";
  return PLAN_LABEL[plan] ?? plan;
}

function statusVariant(status: string): "default" | "secondary" | "outline" | "destructive" {
  if (status === "active" || status === "trialing" || status === "paid") return "default";
  if (status === "past_due" || status === "unpaid" || status === "open") return "destructive";
  if (status === "canceled" || status === "void" || status === "uncollectible") return "outline";
  return "secondary";
}

export function OrgBillingDataPanel() {
  const fetchData = useServerFn(getOrgBillingData);
  const env = getStripeEnvironment();
  const q = useQuery({
    queryKey: ["org-billing-stripe", env],
    queryFn: () => fetchData({ data: { environment: env } }),
    staleTime: 60_000,
  });

  if (q.isLoading) {
    return (
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="h-3.5 w-3.5 animate-spin" /> Stripe-Daten werden geladen…
      </div>
    );
  }
  if (q.error) {
    return (
      <div className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-3 py-2">
        Stripe-Daten konnten nicht geladen werden: {(q.error as Error).message}
      </div>
    );
  }

  const subs = q.data?.subscriptions ?? [];
  const invoices = q.data?.invoices ?? [];
  const totalsByCurrency = invoices.reduce<Record<string, number>>((acc, i) => {
    if (i.status === "paid") acc[i.currency] = (acc[i.currency] ?? 0) + i.amount_paid;
    return acc;
  }, {});

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="text-sm">
          <div className="font-medium">Aktive Subscriptions ({subs.filter(s => s.status === "active" || s.status === "trialing").length} / {subs.length})</div>
          <div className="text-xs text-muted-foreground">
            {Object.keys(totalsByCurrency).length === 0
              ? "Noch keine bezahlten Rechnungen."
              : `Bezahlt gesamt: ${Object.entries(totalsByCurrency).map(([c, v]) => `${v.toFixed(2)} ${c.toUpperCase()}`).join(" · ")}`}
          </div>
        </div>
        <Button variant="ghost" size="sm" onClick={() => q.refetch()} disabled={q.isFetching}>
          {q.isFetching ? <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" /> : <RefreshCcw className="h-3.5 w-3.5 mr-1" />}
          Aktualisieren
        </Button>
      </div>

      {subs.length > 0 && (
        <div>
          <div className="text-xs font-medium text-muted-foreground mb-2">Subscriptions</div>
          <div className="overflow-x-auto rounded-md border">
            <table className="w-full text-xs">
              <thead className="bg-muted/40">
                <tr>
                  <th className="text-left px-3 py-2 font-medium">Plan</th>
                  <th className="text-left px-3 py-2 font-medium">Status</th>
                  <th className="text-left px-3 py-2 font-medium">Läuft bis</th>
                  <th className="text-left px-3 py-2 font-medium">Kündigung</th>
                </tr>
              </thead>
              <tbody>
                {subs.map((s) => (
                  <tr key={s.id} className="border-t">
                    <td className="px-3 py-2">{planLabel(s.plan)}</td>
                    <td className="px-3 py-2">
                      <Badge variant={statusVariant(s.status)} className="text-[10px]">{s.status}</Badge>
                    </td>
                    <td className="px-3 py-2 text-muted-foreground">
                      {s.current_period_end ? new Date(s.current_period_end).toLocaleDateString("de-DE") : "—"}
                    </td>
                    <td className="px-3 py-2 text-muted-foreground">
                      {s.cancel_at_period_end ? "zum Periodenende" : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div>
        <div className="text-xs font-medium text-muted-foreground mb-2">Rechnungen</div>
        {invoices.length === 0 ? (
          <div className="text-xs text-muted-foreground">Noch keine Rechnungen.</div>
        ) : (
          <div className="overflow-x-auto rounded-md border">
            <table className="w-full text-xs">
              <thead className="bg-muted/40">
                <tr>
                  <th className="text-left px-3 py-2 font-medium">Datum</th>
                  <th className="text-left px-3 py-2 font-medium">Nr.</th>
                  <th className="text-left px-3 py-2 font-medium">Position</th>
                  <th className="text-left px-3 py-2 font-medium">Status</th>
                  <th className="text-right px-3 py-2 font-medium">Betrag</th>
                  <th className="px-3 py-2"></th>
                </tr>
              </thead>
              <tbody>
                {invoices.slice(0, 25).map((i) => (
                  <tr key={i.id} className="border-t">
                    <td className="px-3 py-2 text-muted-foreground">
                      {i.created ? new Date(i.created).toLocaleDateString("de-DE") : "—"}
                    </td>
                    <td className="px-3 py-2 font-mono text-[11px]">{i.number ?? "—"}</td>
                    <td className="px-3 py-2">{planLabel(i.plan)}</td>
                    <td className="px-3 py-2">
                      <Badge variant={statusVariant(i.status ?? "")} className="text-[10px]">{i.status ?? "—"}</Badge>
                    </td>
                    <td className="px-3 py-2 text-right font-medium">
                      {(i.status === "paid" ? i.amount_paid : i.amount_due).toFixed(2)} {i.currency.toUpperCase()}
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-1 justify-end">
                        {i.hosted_invoice_url && (
                          <a href={i.hosted_invoice_url} target="_blank" rel="noopener noreferrer"
                             className="inline-flex items-center text-xs underline hover:no-underline">
                            <ExternalLink className="h-3 w-3 mr-0.5" /> öffnen
                          </a>
                        )}
                        {i.pdf_url && (
                          <a href={i.pdf_url} target="_blank" rel="noopener noreferrer"
                             className="inline-flex items-center text-xs underline hover:no-underline">
                            <FileText className="h-3 w-3 mr-0.5" /> PDF
                          </a>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {invoices.length > 25 && (
              <div className="px-3 py-2 text-[11px] text-muted-foreground bg-muted/20">
                … weitere {invoices.length - 25} Rechnungen im Stripe-Portal verfügbar.
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
