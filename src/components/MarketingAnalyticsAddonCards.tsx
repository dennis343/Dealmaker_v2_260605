import { useState } from "react";
import { BarChart3, Check, Sparkles, ArrowRight, Lock, Users } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { useMarketingAnalyticsAddon, ADDON_TIER_DEFAULTS, type AddonTier } from "@/hooks/useMarketingAnalyticsAddon";
import { useQueryClient } from "@tanstack/react-query";
import { ConfirmDialog } from "@/components/ConfirmDialog";

const navy = "#0B1525";
const gold = "#C9952A";
const goldL = "#C9952A22";
const goldM = "#C9952A44";

type Props = {
  basePrice?: number | null;
  annual?: boolean;
  currentPlanId: string | null;
};

const TIER_ORDER: AddonTier[] = ["basis", "erweitert", "voll"];

const TIER_DEFS: { id: AddonTier; tagline: string; bullets: string[] }[] = [
  {
    id: "basis",
    tagline: "Eine Quelle. Sauberer Einstieg.",
    bullets: [
      "1 angebundene Werbe-/Lead-Quelle (Meta, Google Ads, LinkedIn oder GA4)",
      "30 Tage rollierende Datenhaltung",
      "Übersicht & Kampagnen-Report",
      "First-/Last-Touch-Attribution per Klick",
      "CSV-Export der Übersicht",
    ],
  },
  {
    id: "erweitert",
    tagline: "Mehrkanal & echtes Funnel-Reporting.",
    bullets: [
      "Bis zu 3 Quellen parallel angebunden",
      "90 Tage Datenhaltung",
      "Voller Funnel inkl. Sankey-Visualisierung",
      "Kosten- und Wirtschaftlichkeitsmatrix",
      "Manuelles Spend-Tracking pro Kampagne",
      "Heatmap & Score-Histogramm",
    ],
  },
  {
    id: "voll",
    tagline: "Voller Funktionsumfang. Keine Limits.",
    bullets: [
      "Unbegrenzte Quellen (Meta, Google Ads, LinkedIn, GA4 + eigene Webhooks)",
      "365 Tage Datenhaltung",
      "Webhook-Replay & Roh-Log inkl. Bulk-Import",
      "Keyword-Cloud & Creative-Format-Auswertung",
      "Device- & Tactic-Auswertung",
      "Export jeder Ansicht (CSV)",
    ],
  },
];

export function MarketingAnalyticsAddonCards({ currentPlanId }: Props) {
  const { membership, user } = useAuth();
  const { data, isLoading } = useMarketingAnalyticsAddon();
  const qc = useQueryClient();
  const [pendingTier, setPendingTier] = useState<AddonTier | null>(null);
  const [busy, setBusy] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);

  const askToActivate = (tier: AddonTier) => {
    if (!membership?.organization_id || !user) {
      toast.error("Bitte zuerst einloggen.");
      return;
    }
    if (!currentPlanId) {
      toast.error("Erst einen Tarif aktivieren, dann das Add-on hinzufügen.");
      return;
    }
    setPendingTier(tier);
  };

  const confirmActivate = async () => {
    if (!pendingTier || !membership?.organization_id || !user) return;
    const def = ADDON_TIER_DEFAULTS[pendingTier];
    setBusy(true);
    const payload = {
      organization_id: membership.organization_id,
      addon_key: "marketing_analytics" as const,
      tier: pendingTier,
      status: "active" as const,
      source_limit: def.source_limit,
      retention_days: def.retention_days,
      monthly_surcharge_pct: 0,
      flat_price_eur: def.flat_price_eur,
      per_user_overage_eur: def.per_user_overage_eur,
      included_seats: def.included_seats,
      activated_at: new Date().toISOString(),
      cancelled_at: null,
      requested_by: user.id,
    };
    const { error } = data?.addon?.id
      ? await supabase.from("organization_addons").update(payload).eq("id", data.addon.id)
      : await supabase.from("organization_addons").insert(payload);
    setBusy(false);
    if (error) {
      toast.error("Add-on konnte nicht aktiviert werden", { description: error.message });
      return;
    }
    toast.success("Add-on aktiviert", { description: `Marketing Analytics · ${def.label} ist jetzt aktiv.` });
    setPendingTier(null);
    await qc.invalidateQueries({ queryKey: ["marketing-analytics-addon"] });
  };

  const cancelAddon = async () => {
    if (!data?.addon) return;
    setBusy(true);
    const { error } = await supabase
      .from("organization_addons")
      .update({ status: "cancelled", cancelled_at: new Date().toISOString() })
      .eq("id", data.addon.id);
    setBusy(false);
    if (error) {
      toast.error("Kündigung fehlgeschlagen", { description: error.message });
      return;
    }
    toast.success("Add-on gekündigt", { description: "Zugriff bleibt bis zum Ende des Abrechnungszeitraums." });
    setCancelOpen(false);
    await qc.invalidateQueries({ queryKey: ["marketing-analytics-addon"] });
  };

  const activeTier = data?.addon?.status === "active" ? data?.addon.tier : null;
  const pendingActiveTier = data?.addon?.status === "pending" ? data?.addon.tier : null;

  return (
    <div className="rounded-2xl p-5 sm:p-7" style={{ background: "#fff", border: `1.5px solid ${goldM}` }}>
      <div className="flex items-start justify-between gap-4 flex-wrap mb-1">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ background: goldL }}>
            <BarChart3 size={18} style={{ color: gold }} />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-semibold" style={{ color: navy }}>Add-on · Marketing Analytics</h2>
              <span className="text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full"
                style={{ background: goldL, color: gold, border: `1px solid ${goldM}` }}>
                <Sparkles size={9} className="inline mr-1" />Optional
              </span>
            </div>
            <p className="text-sm text-gray-500 mt-0.5">
              Messe, woher deine Leads wirklich kommen – und welcher Werbeeuro sich rechnet. Pauschal pro Monat <strong>für 5 User</strong>; ab User 6 anteilige Zusatzkosten.
            </p>
          </div>
        </div>
        {activeTier && (
          <div className="text-xs rounded-full px-3 py-1.5" style={{ background: `${navy}10`, color: navy }}>
            Aktiv: <strong>{ADDON_TIER_DEFAULTS[activeTier].label}</strong>
            <button onClick={() => setCancelOpen(true)} className="ml-3 underline">
              kündigen
            </button>
          </div>
        )}
      </div>

      {!currentPlanId && (
        <div className="mt-4 mb-2 text-xs rounded-lg px-3 py-2 flex items-start gap-2"
          style={{ background: `${navy}08`, color: navy, border: `1px solid ${navy}22` }}>
          <Lock size={12} className="mt-0.5 shrink-0" />
          Add-on kann erst hinzugebucht werden, wenn ein Basis-Tarif aktiv ist.
        </div>
      )}

      <div className="mt-5 grid grid-cols-1 md:grid-cols-3 gap-3 sm:gap-4">
        {TIER_DEFS.map((t) => {
          const def = ADDON_TIER_DEFAULTS[t.id];
          const isActive = activeTier === t.id;
          const isPending = pendingActiveTier === t.id;
          const isUpgrade = activeTier && TIER_ORDER.indexOf(t.id) > TIER_ORDER.indexOf(activeTier);
          const isDowngrade = activeTier && TIER_ORDER.indexOf(t.id) < TIER_ORDER.indexOf(activeTier);
          let label = "Hinzubuchen";
          if (isActive) label = "Aktiver Plan";
          else if (isPending) label = "Anfrage offen";
          else if (isUpgrade) label = "Upgrade";
          else if (isDowngrade) label = "Downgrade";
          return (
            <div key={t.id} className="rounded-xl p-4 flex flex-col"
              style={{
                border: isActive ? `2px solid ${gold}` : "1.5px solid #e5e7eb",
                background: isActive ? `linear-gradient(160deg, #fff 80%, ${goldL} 100%)` : "#fff",
              }}>
              <div className="text-xs font-semibold uppercase tracking-wider mb-1" style={{ color: gold }}>
                {def.label}
              </div>
              <div className="flex items-end gap-1 mb-1">
                <span className="text-2xl font-bold" style={{ color: navy }}>€{def.flat_price_eur}</span>
                <span className="text-xs text-gray-500 mb-1">/ Monat</span>
              </div>
              <div className="text-[11px] text-gray-500 mb-2 flex items-center gap-1">
                <Users size={11} /> Pauschal für 5 User · ab User 6: <strong>+€{def.per_user_overage_eur}</strong>/User
              </div>
              <p className="text-xs text-gray-600 mb-3">{t.tagline}</p>
              <ul className="space-y-1 mb-4 flex-1">
                {t.bullets.map((b, i) => (
                  <li key={i} className="flex items-start gap-1.5 text-xs text-gray-700">
                    <Check size={12} className="mt-0.5 shrink-0 text-green-600" />
                    <span>{b}</span>
                  </li>
                ))}
              </ul>
              <Button
                disabled={isLoading || isActive || isPending || busy || !currentPlanId}
                onClick={() => askToActivate(t.id)}
                className="w-full"
                style={isActive
                  ? { background: `${navy}14`, color: navy }
                  : { background: gold, color: "#fff" }}
              >
                {label}
                {!isActive && !isPending && <ArrowRight size={13} className="ml-1" />}
              </Button>
            </div>
          );
        })}
      </div>

      <p className="text-[11px] text-gray-400 mt-4">
        Pauschal-Abrechnung pro Monat für bis zu 5 aktive User. Jeder zusätzliche User wird anteilig berechnet (Basis +€30, Erweitert +€60, Voll +€100). Wechsel zwischen den Stufen jederzeit möglich.
      </p>

      <ConfirmDialog
        open={!!pendingTier}
        onOpenChange={(o) => { if (!o) setPendingTier(null); }}
        title={pendingTier ? `Marketing Analytics · ${ADDON_TIER_DEFAULTS[pendingTier].label} buchen?` : ""}
        description={pendingTier ? (
          <>
            Pauschal <strong>€{ADDON_TIER_DEFAULTS[pendingTier].flat_price_eur} / Monat</strong> für 5 User ·
            ab User 6 zusätzlich +€{ADDON_TIER_DEFAULTS[pendingTier].per_user_overage_eur} pro User.
            {activeTier ? " Der aktuelle Tarif wird sofort durch den neuen ersetzt." : " Add-on wird sofort aktiviert."}
          </>
        ) : ""}
        confirmLabel="Jetzt buchen"
        busy={busy}
        onConfirm={confirmActivate}
      />

      <ConfirmDialog
        open={cancelOpen}
        onOpenChange={setCancelOpen}
        title="Add-on Marketing Analytics kündigen?"
        description="Zugriff bleibt bis zum Ende des aktuellen Abrechnungszeitraums bestehen, danach werden alle Marketing-Analytics-Funktionen deaktiviert."
        confirmLabel="Ja, kündigen"
        destructive
        busy={busy}
        onConfirm={cancelAddon}
      />
    </div>
  );
}

// Loader2 reserved for potential future use

