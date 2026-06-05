// Zahlungspläne — gemeinsame Typen, Defaults & Format-Helpers.
// Wird sowohl vom Lead-Detail (PaymentPlanCard) als auch vom Forecast
// (payment-forecast.tsx) genutzt. Keine Server-Logik hier.

import type { Database } from "@/integrations/supabase/types";

export type PaymentPlanType =
  | "full_on_signature"
  | "full_on_funding_decision"
  | "installments"
  | "custom";

export type PaymentFundingSource = "self_pay" | "funding_grant" | "mixed";

export type PaymentPlanStatus = "draft" | "active" | "completed" | "canceled";

export type PaymentInstallmentStatus =
  | "scheduled"
  | "invoiced"
  | "paid"
  | "overdue"
  | "canceled";

export type PaymentPlanRow = Database["public"]["Tables"]["deal_payment_plans"]["Row"];
export type PaymentInstallmentRow =
  Database["public"]["Tables"]["deal_payment_installments"]["Row"];

export const PLAN_TYPE_LABEL: Record<PaymentPlanType, string> = {
  full_on_signature: "Vollzahlung bei Vertragsunterschrift",
  full_on_funding_decision: "Vollzahlung bei Fördermittelbescheid",
  installments: "Ratenzahlung",
  custom: "Individuelle Termine",
};

export const PLAN_TYPE_SHORT: Record<PaymentPlanType, string> = {
  full_on_signature: "Vollzahlung bei Unterschrift",
  full_on_funding_decision: "Vollzahlung bei Fördermittel",
  installments: "Raten",
  custom: "Individuell",
};

export const FUNDING_SOURCE_LABEL: Record<PaymentFundingSource, string> = {
  self_pay: "Eigenleistung (Kunde zahlt selbst)",
  funding_grant: "Fördermittel (z. B. AVGS, Bildungsgutschein)",
  mixed: "Gemischt (Eigenanteil + Fördermittel)",
};

export const INSTALLMENT_STATUS_LABEL: Record<PaymentInstallmentStatus, string> = {
  scheduled: "Geplant",
  invoiced: "In Rechnung gestellt",
  paid: "Bezahlt",
  overdue: "Überfällig",
  canceled: "Storniert",
};

export const INSTALLMENT_STATUS_TONE: Record<PaymentInstallmentStatus, string> = {
  scheduled: "bg-muted text-foreground/80 border-border",
  invoiced: "bg-sky-50 text-sky-800 border-sky-200 dark:bg-sky-950/40 dark:text-sky-200",
  paid: "bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-200",
  overdue: "bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/40 dark:text-rose-200",
  canceled: "bg-muted text-muted-foreground border-border line-through",
};

/** Standard-Plan, wenn der Vertrag nichts anderes regelt. */
export const DEFAULT_PLAN_HINT =
  "Standard: Falls im Vertrag nichts anderes vereinbart ist, ist die volle Zahlung mit der Vertragsunterschrift bzw. dem Fördermittelbescheid fällig.";

export function formatMoney(amount: number | string | null | undefined, currency = "EUR") {
  const n = typeof amount === "string" ? Number(amount) : (amount ?? 0);
  if (!Number.isFinite(n)) return "—";
  return new Intl.NumberFormat("de-DE", {
    style: "currency",
    currency: currency || "EUR",
    maximumFractionDigits: 2,
  }).format(n);
}

export function formatDateDE(d: string | Date | null | undefined) {
  if (!d) return "—";
  const date = typeof d === "string" ? new Date(d) : d;
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" }).format(date);
}

/** Aggregat über die Raten eines Plans. */
export function summarizeInstallments(rows: PaymentInstallmentRow[]) {
  let total = 0, paid = 0, outstanding = 0, overdue = 0;
  let nextDue: PaymentInstallmentRow | null = null;
  const today = new Date(); today.setHours(0, 0, 0, 0);

  for (const r of rows) {
    const amt = Number(r.amount ?? 0);
    if (r.status === "canceled") continue;
    total += amt;
    if (r.status === "paid") paid += Number(r.paid_amount ?? r.amount ?? 0);
    else {
      outstanding += amt;
      if (r.status === "overdue") overdue += amt;
      else if (r.due_date) {
        const due = new Date(r.due_date);
        if (!nextDue || (due < new Date(nextDue.due_date!))) nextDue = r;
      }
    }
  }
  return { total, paid, outstanding, overdue, nextDue };
}

/** Schlägt Raten für eine Ratenzahlung vor: gleiche Beträge, monatlich. */
export function suggestInstallments(opts: {
  total: number;
  count: number;
  startDate: Date;
  currency?: string;
}) {
  const { total, count, startDate } = opts;
  if (count < 1) return [];
  const each = Math.round((total / count) * 100) / 100;
  const remainder = Math.round((total - each * (count - 1)) * 100) / 100;
  const rows: Array<{ label: string; amount: number; due_date: string }> = [];
  for (let i = 0; i < count; i++) {
    const d = new Date(startDate);
    d.setMonth(d.getMonth() + i);
    rows.push({
      label: `Rate ${i + 1} / ${count}`,
      amount: i === count - 1 ? remainder : each,
      due_date: d.toISOString().slice(0, 10),
    });
  }
  return rows;
}
