// PaymentPlanCard — zeigt den Zahlungsplan eines Auftrags (Deal) und
// erlaubt das Anlegen/Bearbeiten der Raten.
//
// Ziele (autismusfreundlich + für Kunde & Anbieter klar):
//  - Einfaches Layout: "Was wurde vereinbart" + Liste der Raten + Status
//  - Klare Defaults: ohne Plan = Standard-Hinweis "Volle Zahlung bei
//    Vertragsunterschrift bzw. Fördermittelbescheid" mit 1-Klick-Übernahme
//  - Jede Rate hat: Beschriftung, Betrag, Fälligkeit, Status (farbig)
//  - "Bezahlt"-Knopf direkt an der Rate für schnelle Pflege
//  - Forecast pro Auftrag: Summe / Bezahlt / Offen / Überfällig
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter, DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { CheckCircle2, Pencil, Plus, Trash2, Wallet, AlertTriangle, FileSignature, HandCoins, CalendarClock, Info } from "lucide-react";
import {
  type PaymentPlanRow, type PaymentInstallmentRow,
  type PaymentPlanType, type PaymentFundingSource, type PaymentInstallmentStatus,
  PLAN_TYPE_LABEL, PLAN_TYPE_SHORT, FUNDING_SOURCE_LABEL,
  INSTALLMENT_STATUS_LABEL, INSTALLMENT_STATUS_TONE,
  DEFAULT_PLAN_HINT, formatMoney, formatDateDE,
  summarizeInstallments, suggestInstallments,
} from "@/lib/payment-plans";

interface Props {
  dealId: string;
  organizationId: string;
  /** Optional: Datum der Vertragsunterschrift (für sinnvolle Defaults) */
  signedAt?: string | null;
}

type PlanWithInstallments = PaymentPlanRow & { installments: PaymentInstallmentRow[] };

export function PaymentPlanCard({ dealId, organizationId, signedAt }: Props) {
  const qc = useQueryClient();
  const queryKey = ["payment-plan", dealId];

  const { data, isLoading } = useQuery({
    queryKey,
    queryFn: async (): Promise<PlanWithInstallments | null> => {
      const { data: plans, error } = await supabase
        .from("deal_payment_plans")
        .select("*")
        .eq("deal_id", dealId)
        .order("created_at", { ascending: true })
        .limit(1);
      if (error) throw error;
      const plan = plans?.[0] ?? null;
      if (!plan) return null;
      const { data: inst, error: e2 } = await supabase
        .from("deal_payment_installments")
        .select("*")
        .eq("payment_plan_id", plan.id)
        .order("position", { ascending: true });
      if (e2) throw e2;
      return { ...plan, installments: inst ?? [] };
    },
  });

  const summary = useMemo(
    () => summarizeInstallments(data?.installments ?? []),
    [data?.installments]
  );

  const acceptDefault = useMutation({
    mutationFn: async (opts: { type: PaymentPlanType }) => {
      const { data: plan, error } = await supabase
        .from("deal_payment_plans")
        .insert({
          deal_id: dealId,
          organization_id: organizationId,
          plan_type: opts.type,
          funding_source: opts.type === "full_on_funding_decision" ? "funding_grant" : "self_pay",
          status: "active",
          total_amount: 0,
          currency: "EUR",
          trigger_event: opts.type === "full_on_funding_decision" ? "funding_approved" : "contract_signed",
          trigger_date: signedAt ? signedAt.slice(0, 10) : null,
          notes: "Aus Vertrag übernommen (Standard).",
        })
        .select("*")
        .single();
      if (error) throw error;
      // genau eine Rate, fällig zum Trigger-Datum
      const { error: e2 } = await supabase
        .from("deal_payment_installments")
        .insert({
          payment_plan_id: plan.id,
          deal_id: dealId,
          organization_id: organizationId,
          position: 1,
          label: opts.type === "full_on_funding_decision" ? "Vollzahlung bei Fördermittelbescheid" : "Vollzahlung bei Unterschrift",
          amount: 0,
          currency: "EUR",
          due_date: signedAt ? signedAt.slice(0, 10) : null,
          status: "scheduled",
        });
      if (e2) throw e2;
      return plan;
    },
    onSuccess: () => {
      toast.success("Standard-Zahlungsplan angelegt. Bitte Betrag ergänzen.");
      qc.invalidateQueries({ queryKey });
    },
    onError: (e: any) => toast.error(e?.message ?? "Konnte Plan nicht anlegen."),
  });

  const markStatus = useMutation({
    mutationFn: async (opts: { id: string; status: PaymentInstallmentStatus }) => {
      const patch: any = { status: opts.status };
      if (opts.status === "paid") patch.paid_at = new Date().toISOString();
      if (opts.status === "invoiced") patch.invoiced_at = new Date().toISOString();
      const { error } = await supabase
        .from("deal_payment_installments")
        .update(patch)
        .eq("id", opts.id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey }),
    onError: (e: any) => toast.error(e?.message ?? "Status nicht änderbar."),
  });

  if (isLoading) {
    return (
      <Card className="p-4 sm:p-5 lg:col-span-2">
        <h2 className="font-serif text-lg mb-2">Zahlungsplan</h2>
        <p className="text-sm text-muted-foreground">Wird geladen …</p>
      </Card>
    );
  }

  return (
    <Card className="p-4 sm:p-5 lg:col-span-2">
      <header className="flex flex-wrap items-start justify-between gap-3 mb-3">
        <div className="min-w-0">
          <h2 className="font-serif text-lg flex items-center gap-2">
            <Wallet className="h-5 w-5 text-primary" />
            Zahlungsplan
          </h2>
          {data ? (
            <p className="text-xs text-muted-foreground mt-1">
              {PLAN_TYPE_LABEL[data.plan_type as PaymentPlanType]}
              {" · "}
              {FUNDING_SOURCE_LABEL[data.funding_source as PaymentFundingSource]}
            </p>
          ) : (
            <p className="text-xs text-muted-foreground mt-1">
              Noch kein Plan hinterlegt.
            </p>
          )}
        </div>
        <PlanEditor
          dealId={dealId}
          organizationId={organizationId}
          existing={data}
          signedAt={signedAt}
          trigger={
            <Button variant={data ? "outline" : "default"} size="sm" className="gap-1.5">
              {data ? <Pencil className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
              {data ? "Plan bearbeiten" : "Plan anlegen"}
            </Button>
          }
        />
      </header>

      {!data && (
        <div className="rounded-lg border border-primary/30 bg-primary/5 p-3 sm:p-4">
          <div className="flex items-start gap-2.5">
            <Info className="h-4 w-4 text-primary mt-0.5 shrink-0" />
            <div className="min-w-0">
              <p className="text-sm leading-relaxed">{DEFAULT_PLAN_HINT}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  className="gap-1.5"
                  onClick={() => acceptDefault.mutate({ type: "full_on_signature" })}
                  disabled={acceptDefault.isPending}
                >
                  <FileSignature className="h-3.5 w-3.5" /> Standard: Bei Unterschrift
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="gap-1.5"
                  onClick={() => acceptDefault.mutate({ type: "full_on_funding_decision" })}
                  disabled={acceptDefault.isPending}
                >
                  <HandCoins className="h-3.5 w-3.5" /> Standard: Bei Fördermittelbescheid
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {data && (
        <>
          {/* Forecast-Kacheln */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-4">
            <SummaryTile label="Gesamt vereinbart" value={formatMoney(summary.total, data.currency)} tone="default" />
            <SummaryTile label="Bezahlt" value={formatMoney(summary.paid, data.currency)} tone="success" />
            <SummaryTile label="Offen" value={formatMoney(summary.outstanding, data.currency)} tone="default" />
            <SummaryTile
              label="Überfällig"
              value={formatMoney(summary.overdue, data.currency)}
              tone={summary.overdue > 0 ? "danger" : "muted"}
            />
          </div>

          {data.notes && (
            <p className="text-xs text-muted-foreground italic mb-3 whitespace-pre-wrap">{data.notes}</p>
          )}

          {/* Trigger */}
          {(data.trigger_event || data.trigger_date) && (
            <p className="text-xs text-muted-foreground mb-3 flex items-center gap-1.5">
              <CalendarClock className="h-3.5 w-3.5" />
              Auslöser: {data.trigger_event === "funding_approved" ? "Fördermittelbescheid" :
                          data.trigger_event === "contract_signed" ? "Vertragsunterschrift" :
                          data.trigger_event ?? "manuell"}
              {data.trigger_date ? ` am ${formatDateDE(data.trigger_date)}` : ""}
            </p>
          )}

          {/* Raten-Liste */}
          {data.installments.length === 0 ? (
            <p className="text-sm text-muted-foreground">Noch keine Raten erfasst. Bitte den Plan bearbeiten.</p>
          ) : (
            <ul className="divide-y rounded-lg border bg-card">
              {data.installments.map((r) => {
                const status = r.status as PaymentInstallmentStatus;
                return (
                  <li key={r.id} className="p-3 sm:p-3.5 flex flex-wrap items-center gap-3">
                    <span className={`text-[10px] uppercase tracking-wider px-2 py-0.5 rounded border ${INSTALLMENT_STATUS_TONE[status]}`}>
                      {INSTALLMENT_STATUS_LABEL[status]}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="font-medium text-sm truncate">{r.label}</div>
                      <div className="text-xs text-muted-foreground">
                        Fällig: {r.due_date ? formatDateDE(r.due_date) : "—"}
                        {r.paid_at ? ` · Bezahlt am ${formatDateDE(r.paid_at)}` : ""}
                      </div>
                    </div>
                    <div className="font-mono text-sm tabular-nums shrink-0">
                      {formatMoney(r.amount, r.currency ?? data.currency)}
                    </div>
                    {status !== "paid" && status !== "canceled" && (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-8 gap-1.5"
                        onClick={() => markStatus.mutate({ id: r.id, status: "paid" })}
                        disabled={markStatus.isPending}
                        title="Als bezahlt markieren"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> Bezahlt
                      </Button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          {summary.overdue > 0 && (
            <div className="mt-3 flex items-start gap-2 text-xs text-rose-700 dark:text-rose-300">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>
                Achtung: {formatMoney(summary.overdue, data.currency)} sind überfällig. Bitte beim Kunden nachfassen.
              </span>
            </div>
          )}
        </>
      )}
    </Card>
  );
}

function SummaryTile({
  label, value, tone,
}: { label: string; value: string; tone: "default" | "success" | "danger" | "muted" }) {
  const cls =
    tone === "success" ? "bg-emerald-50 text-emerald-900 border-emerald-200 dark:bg-emerald-950/30 dark:text-emerald-100 dark:border-emerald-900" :
    tone === "danger"  ? "bg-rose-50 text-rose-900 border-rose-200 dark:bg-rose-950/30 dark:text-rose-100 dark:border-rose-900" :
    tone === "muted"   ? "bg-muted text-muted-foreground border-border" :
                         "bg-card border-border";
  return (
    <div className={`rounded-lg border p-2.5 ${cls}`}>
      <div className="text-[10px] uppercase tracking-wider opacity-70">{label}</div>
      <div className="text-base font-mono tabular-nums mt-0.5">{value}</div>
    </div>
  );
}

/* ──────────────────────────────────────────────────────────────────────────
 * PlanEditor — Dialog für Anlage und Bearbeitung
 * ────────────────────────────────────────────────────────────────────────── */

type DraftInstallment = {
  id?: string;
  label: string;
  amount: string;
  due_date: string;
  status: PaymentInstallmentStatus;
};

function PlanEditor({
  dealId, organizationId, existing, signedAt, trigger,
}: {
  dealId: string;
  organizationId: string;
  existing: PlanWithInstallments | null | undefined;
  signedAt?: string | null;
  trigger: React.ReactNode;
}) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);

  const [planType, setPlanType] = useState<PaymentPlanType>(
    (existing?.plan_type as PaymentPlanType) ?? "full_on_signature"
  );
  const [fundingSource, setFundingSource] = useState<PaymentFundingSource>(
    (existing?.funding_source as PaymentFundingSource) ?? "self_pay"
  );
  const [totalAmount, setTotalAmount] = useState<string>(
    existing?.total_amount ? String(existing.total_amount) : ""
  );
  const [currency, setCurrency] = useState(existing?.currency ?? "EUR");
  const [triggerEvent, setTriggerEvent] = useState<string>(
    existing?.trigger_event ?? "contract_signed"
  );
  const [triggerDate, setTriggerDate] = useState<string>(
    existing?.trigger_date ?? signedAt?.slice(0, 10) ?? ""
  );
  const [notes, setNotes] = useState(existing?.notes ?? "");
  const [installmentCount, setInstallmentCount] = useState<number>(
    existing?.installments?.length && existing.plan_type === "installments"
      ? existing.installments.length : 6
  );

  const [rows, setRows] = useState<DraftInstallment[]>(() =>
    (existing?.installments ?? []).map((r) => ({
      id: r.id,
      label: r.label,
      amount: String(r.amount ?? ""),
      due_date: r.due_date ?? "",
      status: r.status as PaymentInstallmentStatus,
    }))
  );

  // Wenn Plan-Typ wechselt: Raten sinnvoll vorbelegen
  const regenerateRows = () => {
    const total = Number(totalAmount) || 0;
    const start = triggerDate ? new Date(triggerDate) : new Date();
    if (planType === "installments") {
      setRows(
        suggestInstallments({ total, count: installmentCount, startDate: start }).map((r) => ({
          label: r.label, amount: String(r.amount), due_date: r.due_date, status: "scheduled" as const,
        }))
      );
    } else if (planType === "full_on_signature") {
      setRows([{ label: "Vollzahlung bei Unterschrift", amount: String(total || ""), due_date: triggerDate, status: "scheduled" }]);
    } else if (planType === "full_on_funding_decision") {
      setRows([{ label: "Vollzahlung bei Fördermittelbescheid", amount: String(total || ""), due_date: triggerDate, status: "scheduled" }]);
    } else if (rows.length === 0) {
      setRows([{ label: "Termin 1", amount: String(total || ""), due_date: triggerDate, status: "scheduled" }]);
    }
  };

  const save = useMutation({
    mutationFn: async () => {
      const computedTotal = rows.reduce((s, r) => s + (Number(r.amount) || 0), 0);
      const totalToStore = Number(totalAmount) || computedTotal;

      let planId = existing?.id;
      if (!planId) {
        const { data, error } = await supabase
          .from("deal_payment_plans")
          .insert({
            deal_id: dealId,
            organization_id: organizationId,
            plan_type: planType,
            funding_source: fundingSource,
            status: "active",
            total_amount: totalToStore,
            currency,
            trigger_event: triggerEvent || null,
            trigger_date: triggerDate || null,
            notes: notes || null,
          })
          .select("id")
          .single();
        if (error) throw error;
        planId = data.id;
      } else {
        const { error } = await supabase
          .from("deal_payment_plans")
          .update({
            plan_type: planType,
            funding_source: fundingSource,
            total_amount: totalToStore,
            currency,
            trigger_event: triggerEvent || null,
            trigger_date: triggerDate || null,
            notes: notes || null,
          })
          .eq("id", planId);
        if (error) throw error;
      }

      // Raten neu schreiben (einfach: löschen + neu einfügen, behält den Status für Zeilen mit id über patch)
      const existingIds = (existing?.installments ?? []).map((r) => r.id);
      const keptIds = rows.filter((r) => r.id).map((r) => r.id!) as string[];
      const toDelete = existingIds.filter((id) => !keptIds.includes(id));
      if (toDelete.length) {
        const { error } = await supabase
          .from("deal_payment_installments")
          .delete()
          .in("id", toDelete);
        if (error) throw error;
      }

      for (let i = 0; i < rows.length; i++) {
        const r = rows[i];
        const payload = {
          payment_plan_id: planId!,
          deal_id: dealId,
          organization_id: organizationId,
          position: i + 1,
          label: r.label || `Termin ${i + 1}`,
          amount: Number(r.amount) || 0,
          currency,
          due_date: r.due_date || null,
          status: r.status,
        };
        if (r.id) {
          const { error } = await supabase
            .from("deal_payment_installments")
            .update(payload)
            .eq("id", r.id);
          if (error) throw error;
        } else {
          const { error } = await supabase
            .from("deal_payment_installments")
            .insert(payload);
          if (error) throw error;
        }
      }
    },
    onSuccess: () => {
      toast.success("Zahlungsplan gespeichert.");
      qc.invalidateQueries({ queryKey: ["payment-plan", dealId] });
      qc.invalidateQueries({ queryKey: ["payment-forecast"] });
      setOpen(false);
    },
    onError: (e: any) => toast.error(e?.message ?? "Speichern fehlgeschlagen."),
  });

  const remove = useMutation({
    mutationFn: async () => {
      if (!existing) return;
      const { error } = await supabase
        .from("deal_payment_plans")
        .delete()
        .eq("id", existing.id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Zahlungsplan gelöscht.");
      qc.invalidateQueries({ queryKey: ["payment-plan", dealId] });
      qc.invalidateQueries({ queryKey: ["payment-forecast"] });
      setOpen(false);
    },
    onError: (e: any) => toast.error(e?.message ?? "Löschen fehlgeschlagen."),
  });

  const rowsTotal = rows.reduce((s, r) => s + (Number(r.amount) || 0), 0);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Zahlungsplan {existing ? "bearbeiten" : "anlegen"}</DialogTitle>
          <DialogDescription>
            Lege fest, wie der Auftrag bezahlt wird – Vollzahlung oder Raten. Die Daten erscheinen
            sowohl in der Auftragsansicht als auch im Forecast.
          </DialogDescription>
        </DialogHeader>

        <div className="grid sm:grid-cols-2 gap-3 mt-2">
          <Field label="Zahlungs-Modell">
            <Select value={planType} onValueChange={(v) => setPlanType(v as PaymentPlanType)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {(Object.keys(PLAN_TYPE_LABEL) as PaymentPlanType[]).map((k) => (
                  <SelectItem key={k} value={k}>{PLAN_TYPE_LABEL[k]}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>

          <Field label="Finanzierung">
            <Select value={fundingSource} onValueChange={(v) => setFundingSource(v as PaymentFundingSource)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="self_pay">{FUNDING_SOURCE_LABEL.self_pay}</SelectItem>
                <SelectItem value="funding_grant">{FUNDING_SOURCE_LABEL.funding_grant}</SelectItem>
                <SelectItem value="mixed">{FUNDING_SOURCE_LABEL.mixed}</SelectItem>
              </SelectContent>
            </Select>
          </Field>

          <Field label="Gesamt-Auftragswert">
            <div className="flex gap-2">
              <Input
                type="number" min="0" step="0.01" inputMode="decimal"
                value={totalAmount}
                onChange={(e) => setTotalAmount(e.target.value)}
                placeholder="z. B. 2400.00"
              />
              <Input
                className="w-20"
                maxLength={3}
                value={currency}
                onChange={(e) => setCurrency(e.target.value.toUpperCase().slice(0, 3))}
              />
            </div>
          </Field>

          <Field label="Auslöser (Trigger)">
            <Select value={triggerEvent} onValueChange={setTriggerEvent}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="contract_signed">Vertragsunterschrift</SelectItem>
                <SelectItem value="funding_approved">Fördermittelbescheid</SelectItem>
                <SelectItem value="manual">Manuell / anders</SelectItem>
              </SelectContent>
            </Select>
          </Field>

          <Field label="Datum des Auslösers">
            <Input type="date" value={triggerDate} onChange={(e) => setTriggerDate(e.target.value)} />
          </Field>

          {planType === "installments" && (
            <Field label="Anzahl Raten">
              <Input
                type="number" min="1" max="60" step="1"
                value={installmentCount}
                onChange={(e) => setInstallmentCount(Math.max(1, Number(e.target.value) || 1))}
              />
            </Field>
          )}

          <Field label="Notiz (intern)" className="sm:col-span-2">
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2}
              placeholder="z. B. Eigenanteil 20%, Rest über AVGS"
            />
          </Field>
        </div>

        <div className="mt-4 flex items-center justify-between gap-2">
          <h3 className="font-medium text-sm">Raten / Termine</h3>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={regenerateRows} type="button">
              Aus Modell neu vorschlagen
            </Button>
            <Button
              size="sm" variant="ghost" type="button"
              onClick={() => setRows((r) => [...r, { label: `Termin ${r.length + 1}`, amount: "", due_date: "", status: "scheduled" }])}
            >
              <Plus className="h-3.5 w-3.5 mr-1" /> Zeile
            </Button>
          </div>
        </div>

        <div className="mt-2 rounded-lg border divide-y">
          {rows.length === 0 && (
            <div className="p-3 text-sm text-muted-foreground">
              Noch keine Raten. Klicke „Aus Modell neu vorschlagen" oder „+ Zeile".
            </div>
          )}
          {rows.map((r, idx) => (
            <div key={idx} className="p-2.5 grid grid-cols-12 gap-2 items-center">
              <Input
                className="col-span-12 sm:col-span-4"
                placeholder={`Termin ${idx + 1}`}
                value={r.label}
                onChange={(e) => setRows((arr) => arr.map((x, i) => i === idx ? { ...x, label: e.target.value } : x))}
              />
              <Input
                className="col-span-5 sm:col-span-3"
                type="number" min="0" step="0.01" inputMode="decimal"
                placeholder="Betrag"
                value={r.amount}
                onChange={(e) => setRows((arr) => arr.map((x, i) => i === idx ? { ...x, amount: e.target.value } : x))}
              />
              <Input
                className="col-span-5 sm:col-span-3"
                type="date"
                value={r.due_date}
                onChange={(e) => setRows((arr) => arr.map((x, i) => i === idx ? { ...x, due_date: e.target.value } : x))}
              />
              <Select
                value={r.status}
                onValueChange={(v) => setRows((arr) => arr.map((x, i) => i === idx ? { ...x, status: v as PaymentInstallmentStatus } : x))}
              >
                <SelectTrigger className="col-span-1 sm:col-span-1 w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {(Object.keys(INSTALLMENT_STATUS_LABEL) as PaymentInstallmentStatus[]).map((k) => (
                    <SelectItem key={k} value={k}>{INSTALLMENT_STATUS_LABEL[k]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                type="button" size="icon" variant="ghost"
                className="col-span-1 h-9 w-9 text-muted-foreground hover:text-rose-600"
                onClick={() => setRows((arr) => arr.filter((_, i) => i !== idx))}
                aria-label="Entfernen"
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          ))}
        </div>

        <div className="mt-3 flex items-center justify-between text-xs text-muted-foreground">
          <span>Summe Raten</span>
          <span className="font-mono tabular-nums">{formatMoney(rowsTotal, currency)}</span>
        </div>
        {Number(totalAmount) > 0 && Math.abs(rowsTotal - Number(totalAmount)) > 0.01 && (
          <p className="text-xs text-amber-700 dark:text-amber-300 mt-1">
            Hinweis: Summe der Raten ({formatMoney(rowsTotal, currency)}) weicht vom Auftragswert ({formatMoney(Number(totalAmount), currency)}) ab.
          </p>
        )}

        <DialogFooter className="mt-4 gap-2">
          {existing && (
            <Button
              variant="ghost" type="button"
              className="text-rose-600 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/30 mr-auto"
              onClick={() => { if (confirm("Zahlungsplan wirklich löschen?")) remove.mutate(); }}
              disabled={remove.isPending}
            >
              <Trash2 className="h-4 w-4 mr-1.5" /> Plan löschen
            </Button>
          )}
          <Button variant="outline" type="button" onClick={() => setOpen(false)}>Abbrechen</Button>
          <Button type="button" onClick={() => save.mutate()} disabled={save.isPending}>
            Speichern
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Field({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={className}>
      <Label className="text-xs text-muted-foreground">{label}</Label>
      <div className="mt-1">{children}</div>
    </div>
  );
}

/** Re-export für den Forecast-Header */
export { PLAN_TYPE_SHORT };
