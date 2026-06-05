// Zahlungs-Forecast — org-weite Übersicht aller geplanten Zahlungseingänge.
// Für den Anbieter: was kommt in den nächsten Monaten an Geld?
// Für den Kunden-/Auftrags-Blick: Klick auf eine Zeile öffnet den Auftrag.
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import {
  formatMoney, formatDateDE,
  INSTALLMENT_STATUS_LABEL, INSTALLMENT_STATUS_TONE,
  type PaymentInstallmentStatus,
} from "@/lib/payment-plans";
import { Wallet, TrendingUp } from "lucide-react";

export const Route = createFileRoute("/_authenticated/payment-forecast")({ component: ForecastPage });

function ForecastPage() {
  const { data, isLoading } = useQuery({
    queryKey: ["payment-forecast"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("deal_payment_installments")
        .select("id, deal_id, label, amount, currency, due_date, status, paid_at, paid_amount, deals(title, contacts(full_name))")
        .order("due_date", { ascending: true })
        .limit(2000);
      if (error) throw error;
      return data ?? [];
    },
  });

  const grouped = useMemo(() => {
    const buckets = new Map<string, { label: string; total: number; paid: number; outstanding: number; overdue: number; rows: any[] }>();
    const today = new Date(); today.setHours(0,0,0,0);
    for (const r of (data ?? [])) {
      if (r.status === "canceled") continue;
      const due = r.due_date ? new Date(r.due_date) : null;
      const key = due ? `${due.getFullYear()}-${String(due.getMonth()+1).padStart(2,"0")}` : "unscheduled";
      const label = due
        ? new Intl.DateTimeFormat("de-DE", { month: "long", year: "numeric" }).format(due)
        : "Ohne Termin";
      const b = buckets.get(key) ?? { label, total: 0, paid: 0, outstanding: 0, overdue: 0, rows: [] };
      const amt = Number(r.amount ?? 0);
      b.total += amt;
      if (r.status === "paid") b.paid += Number(r.paid_amount ?? r.amount ?? 0);
      else {
        b.outstanding += amt;
        if (r.status === "overdue" || (due && due < today)) b.overdue += amt;
      }
      b.rows.push(r);
      buckets.set(key, b);
    }
    return [...buckets.entries()].sort(([a],[b]) => a.localeCompare(b));
  }, [data]);

  const totals = useMemo(() => {
    let total = 0, paid = 0, outstanding = 0, overdue = 0;
    for (const [, b] of grouped) { total += b.total; paid += b.paid; outstanding += b.outstanding; overdue += b.overdue; }
    return { total, paid, outstanding, overdue };
  }, [grouped]);

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-4 max-w-5xl">
      <header>
        <h1 className="font-serif text-2xl sm:text-3xl flex items-center gap-2">
          <TrendingUp className="h-6 w-6 text-primary" /> Zahlungs-Forecast
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          Übersicht aller vereinbarten Zahlungen aus den Aufträgen Deiner Organisation – gruppiert nach Fälligkeits-Monat.
        </p>
      </header>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <Tile label="Gesamt geplant" value={formatMoney(totals.total)} />
        <Tile label="Bereits bezahlt" value={formatMoney(totals.paid)} tone="success" />
        <Tile label="Noch offen" value={formatMoney(totals.outstanding)} />
        <Tile label="Überfällig" value={formatMoney(totals.overdue)} tone={totals.overdue > 0 ? "danger" : "muted"} />
      </div>

      {isLoading ? (
        <p className="text-sm text-muted-foreground">Wird geladen …</p>
      ) : grouped.length === 0 ? (
        <Card className="p-6 text-center">
          <Wallet className="h-8 w-8 text-muted-foreground mx-auto mb-2" />
          <p className="text-sm text-muted-foreground">
            Noch keine Zahlungspläne hinterlegt. Lege im jeweiligen Auftrag einen Zahlungsplan an.
          </p>
        </Card>
      ) : (
        grouped.map(([key, b]) => (
          <Card key={key} className="p-4 sm:p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-3 mb-3">
              <h2 className="font-serif text-lg capitalize">{b.label}</h2>
              <div className="text-xs text-muted-foreground flex gap-3 flex-wrap">
                <span>Geplant: <span className="font-mono text-foreground">{formatMoney(b.total)}</span></span>
                <span>Bezahlt: <span className="font-mono text-emerald-700 dark:text-emerald-300">{formatMoney(b.paid)}</span></span>
                <span>Offen: <span className="font-mono">{formatMoney(b.outstanding)}</span></span>
                {b.overdue > 0 && <span>Überfällig: <span className="font-mono text-rose-700 dark:text-rose-300">{formatMoney(b.overdue)}</span></span>}
              </div>
            </div>
            <ul className="divide-y rounded-lg border">
              {b.rows.map((r: any) => {
                const status = r.status as PaymentInstallmentStatus;
                return (
                  <li key={r.id} className="p-2.5 sm:p-3 flex flex-wrap items-center gap-3">
                    <span className={`text-[10px] uppercase tracking-wider px-2 py-0.5 rounded border ${INSTALLMENT_STATUS_TONE[status]}`}>
                      {INSTALLMENT_STATUS_LABEL[status]}
                    </span>
                    <Link
                      to="/leads/$id" params={{ id: r.deal_id }}
                      className="min-w-0 flex-1 hover:underline"
                    >
                      <div className="text-sm font-medium truncate">
                        {r.deals?.title || r.deals?.contacts?.full_name || "Auftrag"}
                      </div>
                      <div className="text-xs text-muted-foreground truncate">
                        {r.label} · Fällig {formatDateDE(r.due_date)}
                      </div>
                    </Link>
                    <div className="font-mono text-sm tabular-nums shrink-0">
                      {formatMoney(r.amount, r.currency ?? "EUR")}
                    </div>
                  </li>
                );
              })}
            </ul>
          </Card>
        ))
      )}
    </div>
  );
}

function Tile({ label, value, tone }: { label: string; value: string; tone?: "success" | "danger" | "muted" }) {
  const cls =
    tone === "success" ? "bg-emerald-50 text-emerald-900 border-emerald-200 dark:bg-emerald-950/30 dark:text-emerald-100" :
    tone === "danger"  ? "bg-rose-50 text-rose-900 border-rose-200 dark:bg-rose-950/30 dark:text-rose-100" :
    tone === "muted"   ? "bg-muted text-muted-foreground" : "bg-card";
  return (
    <Card className={`p-3 ${cls}`}>
      <div className="text-[10px] uppercase tracking-wider opacity-70">{label}</div>
      <div className="text-lg font-mono tabular-nums mt-0.5">{value}</div>
    </Card>
  );
}
