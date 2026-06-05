// Split addon cards: Live Call Coach (2A) and Offline Coaching (2B).
// Each section books its own addon_key independently.
// Prices use ADDON_TIER_DEFAULTS (doubled): Basis €300, Erweitert €600, Voll €1000.
import { useState } from "react";
import { Headphones, Radio, Check, Sparkles, ArrowRight, Lock, Users } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { useLiveCallCoachAddon, useOfflineCoachingAddon } from "@/hooks/useCallIntelligenceAddon";
import { ADDON_TIER_DEFAULTS, type AddonTier } from "@/hooks/useMarketingAnalyticsAddon";
import { useQueryClient } from "@tanstack/react-query";
import { ConfirmDialog } from "@/components/ConfirmDialog";

const navy = "#0B1525";
const gold = "#C9952A";
const goldL = "#C9952A22";
const goldM = "#C9952A44";

const TIER_ORDER: AddonTier[] = ["basis", "erweitert", "voll"];

type BlockProps = {
  variant: "live" | "offline";
  currentPlanId: string | null;
};

type BlockConfig = {
  badge: string;
  title: string;
  intro: string;
  icon: React.ComponentType<{ size?: number; style?: React.CSSProperties; className?: string }>;
  addonKey: "live_call_coach" | "offline_coaching";
  queryKey: string;
  toastLabel: string;
  cancelTitle: string;
  cancelDescription: string;
  useHook: typeof useLiveCallCoachAddon;
  tierDefs: { id: AddonTier; tagline: string; bullets: string[] }[];
};

const LIVE_TIERS: BlockConfig["tierDefs"] = [
  {
    id: "basis",
    tagline: "Echtzeit-Sentiment & Live-Hinweise im Anruf.",
    bullets: [
      "Live-Sentiment & Stresserkennung",
      "1 Standard-Playbook (Einwand-Bibliothek)",
      "Live-Hinweis-Panel im Anruf",
      "Sitzungs-Übersicht im Admin",
    ],
  },
  {
    id: "erweitert",
    tagline: "Live Sales Signal Engine inkl. Hotspot-Erkennung.",
    bullets: [
      "Live Sales Signal Engine (Echtzeit-Hinweise im Anruf)",
      "Bis zu 3 aktive Playbooks gleichzeitig",
      "Einwand-Hotspots in Echtzeit",
      "Closing-Probability live im Anruf",
      "Skript-Performance-Auswertung & Heatmap",
    ],
  },
  {
    id: "voll",
    tagline: "Echtzeit-Einwandbehandlung mit KI-Vorschlägen.",
    bullets: [
      "Echtzeit-Einwandbehandlung mit Vorschlägen",
      "Unbegrenzte Custom-Playbooks",
      "Vorschlag-Queue: KI-Vorlagen genehmigen & teilen",
      "Smart-Skript-Paste mit KI-Zerlegung",
      "Stress-/Resistance-Indikatoren live",
    ],
  },
];

const OFFLINE_TIERS: BlockConfig["tierDefs"] = [
  {
    id: "basis",
    tagline: "Aufzeichnung & Transkript für die Nachbereitung.",
    bullets: [
      "Call-Aufzeichnung & Transkript",
      "Basis-Sentiment pro Gespräch (nachträglich)",
      "Sitzungs-Übersicht im Admin",
      "30 Tage Aufbewahrung",
    ],
  },
  {
    id: "erweitert",
    tagline: "Coaching-Report pro Vertriebler & Wissensbasis.",
    bullets: [
      "Coaching-Report pro Vertriebler (Calls, Score-Δ, Einwand-Hotspots)",
      "Wissensbasis (eigene Tipps & Beispiele)",
      "Skript-Performance-Auswertung (offline)",
      "Bis zu 3 aktive Playbooks gleichzeitig",
      "90 Tage Aufbewahrung",
    ],
  },
  {
    id: "voll",
    tagline: "Vollständige Coaching-Suite inkl. Export & Custom-Playbooks.",
    bullets: [
      "Unbegrenzte Custom-Playbooks",
      "Vorschlag-Queue: KI-Vorlagen genehmigen & teilen",
      "Smart-Skript-Paste mit KI-Zerlegung in Sektionen",
      "Closing-Probability-Analyse (post-call)",
      "365 Tage Aufbewahrung · Export jeder Sitzung",
    ],
  },
];

function BlockCards({ variant, currentPlanId }: BlockProps) {
  const cfg: BlockConfig =
    variant === "live"
      ? {
          badge: "2 A",
          title: "Add-on · Live Call Coach",
          intro:
            "Live-Coach in Echtzeit: Live Sales Signal Engine, Hinweise und Einwandbehandlung während des laufenden Anrufs.",
          icon: Radio,
          addonKey: "live_call_coach",
          queryKey: "live-call-coach-addon",
          toastLabel: "Live Call Coach",
          cancelTitle: "Add-on Live Call Coach kündigen?",
          cancelDescription:
            "Zugriff bleibt bis zum Ende des aktuellen Abrechnungszeitraums bestehen, danach werden alle Live-Coach-Funktionen deaktiviert.",
          useHook: useLiveCallCoachAddon,
          tierDefs: LIVE_TIERS,
        }
      : {
          badge: "2 B",
          title: "Add-on · Offline Coaching",
          intro:
            "Aufzeichnung, Transkript, Coaching-Reports pro Vertriebler und Playbook-Auswertung – alles nach dem Anruf.",
          icon: Headphones,
          addonKey: "offline_coaching",
          queryKey: "offline-coaching-addon",
          toastLabel: "Offline Coaching",
          cancelTitle: "Add-on Offline Coaching kündigen?",
          cancelDescription:
            "Zugriff bleibt bis zum Ende des aktuellen Abrechnungszeitraums bestehen, danach werden alle Offline-Coaching-Funktionen deaktiviert.",
          useHook: useOfflineCoachingAddon,
          tierDefs: OFFLINE_TIERS,
        };

  const { membership, user } = useAuth();
  const { data, isLoading } = cfg.useHook();
  const qc = useQueryClient();
  const Icon = cfg.icon;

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
      addon_key: cfg.addonKey as any,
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
    toast.success("Add-on aktiviert", {
      description: `${cfg.toastLabel} · ${def.label} ist jetzt aktiv.`,
    });
    setPendingTier(null);
    await qc.invalidateQueries({ queryKey: [cfg.queryKey] });
    await qc.invalidateQueries({ queryKey: ["call-intelligence-addon"] });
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
    toast.success("Add-on gekündigt", {
      description: "Zugriff bleibt bis zum Ende des Abrechnungszeitraums.",
    });
    setCancelOpen(false);
    await qc.invalidateQueries({ queryKey: [cfg.queryKey] });
    await qc.invalidateQueries({ queryKey: ["call-intelligence-addon"] });
  };

  const activeTier = data?.addon?.status === "active" ? data?.addon.tier : null;
  const pendingActiveTier = data?.addon?.status === "pending" ? data?.addon.tier : null;

  return (
    <div className="rounded-2xl p-5 sm:p-7" style={{ background: "#fff", border: `1.5px solid ${goldM}` }}>
      <div className="flex items-start justify-between gap-4 flex-wrap mb-1">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ background: goldL }}>
            <Icon size={18} style={{ color: gold }} />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span
                className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md"
                style={{ background: navy, color: "#fff" }}
              >
                {cfg.badge}
              </span>
              <h2 className="text-xl font-semibold" style={{ color: navy }}>
                {cfg.title}
              </h2>
              <span
                className="text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full"
                style={{ background: goldL, color: gold, border: `1px solid ${goldM}` }}
              >
                <Sparkles size={9} className="inline mr-1" />
                Optional
              </span>
            </div>
            <p className="text-sm text-gray-500 mt-0.5">
              {cfg.intro} Pauschal pro Monat <strong>für 5 User</strong>; ab User 6 anteilige Zusatzkosten.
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
        <div
          className="mt-4 mb-2 text-xs rounded-lg px-3 py-2 flex items-start gap-2"
          style={{ background: `${navy}08`, color: navy, border: `1px solid ${navy}22` }}
        >
          <Lock size={12} className="mt-0.5 shrink-0" />
          Add-on kann erst hinzugebucht werden, wenn ein Basis-Tarif aktiv ist.
        </div>
      )}

      <div className="mt-5 grid grid-cols-1 md:grid-cols-3 gap-3 sm:gap-4">
        {cfg.tierDefs.map((t) => {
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
            <div
              key={t.id}
              className="rounded-xl p-4 flex flex-col"
              style={{
                border: isActive ? `2px solid ${gold}` : "1.5px solid #e5e7eb",
                background: isActive ? `linear-gradient(160deg, #fff 80%, ${goldL} 100%)` : "#fff",
              }}
            >
              <div className="text-xs font-semibold uppercase tracking-wider mb-1" style={{ color: gold }}>
                {def.label}
              </div>
              <div className="flex items-end gap-1 mb-1">
                <span className="text-2xl font-bold" style={{ color: navy }}>
                  €{def.flat_price_eur}
                </span>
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
                style={isActive ? { background: `${navy}14`, color: navy } : { background: gold, color: "#fff" }}
              >
                {label}
                {!isActive && !isPending && <ArrowRight size={13} className="ml-1" />}
              </Button>
            </div>
          );
        })}
      </div>

      <p className="text-[11px] text-gray-400 mt-4">
        Pauschal-Abrechnung pro Monat für bis zu 5 aktive User. Jeder zusätzliche User wird anteilig berechnet
        (Basis +€60, Erweitert +€120, Voll +€200). KI-Token werden über das Token-Budget des jeweiligen Basis-Tarifs
        verrechnet.
      </p>

      <ConfirmDialog
        open={!!pendingTier}
        onOpenChange={(o) => {
          if (!o) setPendingTier(null);
        }}
        title={pendingTier ? `${cfg.toastLabel} · ${ADDON_TIER_DEFAULTS[pendingTier].label} buchen?` : ""}
        description={
          pendingTier ? (
            <>
              Pauschal <strong>€{ADDON_TIER_DEFAULTS[pendingTier].flat_price_eur} / Monat</strong> für 5 User · ab User
              6 zusätzlich +€{ADDON_TIER_DEFAULTS[pendingTier].per_user_overage_eur} pro User.
              {activeTier
                ? " Der aktuelle Tarif wird sofort durch den neuen ersetzt."
                : " Add-on wird sofort aktiviert."}
            </>
          ) : (
            ""
          )
        }
        confirmLabel="Jetzt buchen"
        busy={busy}
        onConfirm={confirmActivate}
      />

      <ConfirmDialog
        open={cancelOpen}
        onOpenChange={setCancelOpen}
        title={cfg.cancelTitle}
        description={cfg.cancelDescription}
        confirmLabel="Ja, kündigen"
        destructive
        busy={busy}
        onConfirm={cancelAddon}
      />
    </div>
  );
}

export function LiveCallCoachAddonCards({ currentPlanId }: { currentPlanId: string | null }) {
  return <BlockCards variant="live" currentPlanId={currentPlanId} />;
}

export function OfflineCoachingAddonCards({ currentPlanId }: { currentPlanId: string | null }) {
  return <BlockCards variant="offline" currentPlanId={currentPlanId} />;
}
