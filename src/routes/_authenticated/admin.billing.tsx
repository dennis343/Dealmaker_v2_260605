import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Select, SelectTrigger, SelectValue, SelectContent, SelectItem,
} from "@/components/ui/select";
import { toast } from "sonner";
import { ADDON_TIER_DEFAULTS, type AddonTier } from "@/hooks/useMarketingAnalyticsAddon";
import { Sparkles, Crown, ExternalLink, Loader2 } from "lucide-react";
import { useSubscription } from "@/hooks/useSubscription";
import { createPortalSession } from "@/lib/payments.functions";
import { OrgBillingDataPanel } from "@/components/OrgBillingDataPanel";
import { getStripeEnvironment } from "@/lib/stripe";
import { useState } from "react";

export const Route = createFileRoute("/_authenticated/admin/billing")({
  component: BillingAdmin,
  head: () => ({ meta: [{ title: "Tarif & Add-ons – Administration" }] }),
});

type PlanTier = "starter" | "pro" | "scale" | "enterprise";
const PLAN_LABELS: Record<PlanTier, string> = {
  starter: "Starter",
  pro: "Pro",
  scale: "Scale",
  enterprise: "Enterprise",
};

function BillingAdmin() {
  const { membership, hasPermission } = useAuth();
  const qc = useQueryClient();
  const orgId = membership?.organization_id;

  const { data: org, isLoading } = useQuery({
    queryKey: ["org-billing", orgId],
    enabled: !!orgId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("organizations")
        .select("id, name, current_plan, billing_cycle, plan_started_at, seat_limit_override, is_internal_eskalator")
        .eq("id", orgId!)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  const { data: addon } = useQuery({
    queryKey: ["org-addon-marketing", orgId],
    enabled: !!orgId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("organization_addons")
        .select("*")
        .eq("organization_id", orgId!)
        .eq("addon_key", "marketing_analytics")
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  const setPlan = useMutation({
    mutationFn: async (plan: PlanTier) => {
      const { error } = await supabase
        .from("organizations")
        .update({ current_plan: plan, plan_started_at: org?.plan_started_at ?? new Date().toISOString() })
        .eq("id", orgId!);
      if (error) throw error;
    },
    onSuccess: (_d, plan) => {
      toast.success(`Tarif auf ${PLAN_LABELS[plan]} gesetzt.`);
      qc.invalidateQueries({ queryKey: ["org-billing"] });
    },
    onError: (e: any) => toast.error(e.message ?? "Fehler"),
  });

  const setAddon = useMutation({
    mutationFn: async (next: { tier: AddonTier | null; status: "active" | "cancelled" | "pending"; free?: boolean }) => {
      if (next.tier === null) {
        // cancel
        if (!addon?.id) return;
        const { error } = await supabase
          .from("organization_addons")
          .update({ status: "cancelled", cancelled_at: new Date().toISOString() })
          .eq("id", addon.id);
        if (error) throw error;
        return;
      }
      const defaults = ADDON_TIER_DEFAULTS[next.tier];
      const payload = {
        organization_id: orgId!,
        addon_key: "marketing_analytics" as const,
        tier: next.tier,
        status: next.status,
        source_limit: defaults.source_limit,
        retention_days: defaults.retention_days,
        monthly_surcharge_pct: 0,
        flat_price_eur: next.free ? 0 : defaults.flat_price_eur,
        per_user_overage_eur: next.free ? 0 : defaults.per_user_overage_eur,
        included_seats: defaults.included_seats,
        activated_at: next.status === "active" ? new Date().toISOString() : null,
        cancelled_at: null,
      };
      if (addon?.id) {
        const { error } = await supabase
          .from("organization_addons")
          .update(payload)
          .eq("id", addon.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("organization_addons").insert(payload);
        if (error) throw error;
      }
    },
    onSuccess: () => {
      toast.success("Add-on aktualisiert");
      qc.invalidateQueries({ queryKey: ["org-addon-marketing"] });
    },
    onError: (e: any) => toast.error(e.message ?? "Fehler"),
  });

  if (!hasPermission("manage_users")) {
    return <Card className="p-6"><p className="text-sm">Keine Berechtigung.</p></Card>;
  }
  if (isLoading) return <Card className="p-6"><p className="text-sm text-muted-foreground">Lade…</p></Card>;
  if (!org) return <Card className="p-6"><p className="text-sm text-muted-foreground">Keine Organisation gefunden.</p></Card>;

  const currentPlan = (org.current_plan as PlanTier | null) ?? null;
  const addonTier = (addon?.tier as AddonTier | undefined) ?? null;
  const addonStatus = addon?.status as ("pending" | "active" | "cancelled" | undefined) ?? null;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-serif text-xl">Tarif & Add-ons</h2>
        <p className="text-sm text-muted-foreground mt-1">
          Sieh und ändere, welcher Tarif und welche Add-ons für <strong>{org.name}</strong> aktiv sind.
        </p>
      </div>

      {org.is_internal_eskalator && (
        <Card className="p-4 border-amber-300 bg-amber-50">
          <div className="flex items-start gap-3">
            <Crown className="h-5 w-5 text-amber-600 mt-0.5 shrink-0" />
            <div className="text-sm">
              <div className="font-medium text-amber-900">Eskalator-intern – kostenfrei freigeschaltet</div>
              <p className="text-amber-800 mt-1">
                Diese Organisation enthält Mitarbeiter mit <code>@eskalator.ag</code>-Adresse und ist automatisch auf <strong>Scale</strong> inkl. <strong>Marketing Analytics (Scale)</strong> ohne Aufpreis gesetzt.
              </p>
            </div>
          </div>
        </Card>
      )}

      {/* Plan card */}
      <Card className="p-5 space-y-4">
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <div>
            <h3 className="font-medium">Aktueller Tarif</h3>
            <p className="text-xs text-muted-foreground">Bestimmt Funktionsumfang & Sitzplätze.</p>
          </div>
          <Badge variant={currentPlan ? "default" : "secondary"} className="text-xs">
            {currentPlan ? PLAN_LABELS[currentPlan] : "Kein Tarif gesetzt"}
          </Badge>
        </div>
        <div className="flex items-end gap-3 flex-wrap">
          <div className="flex-1 min-w-[200px]">
            <label className="text-xs text-muted-foreground">Tarif wechseln</label>
            <Select
              value={currentPlan ?? ""}
              onValueChange={(v) => setPlan.mutate(v as PlanTier)}
            >
              <SelectTrigger><SelectValue placeholder="Tarif wählen" /></SelectTrigger>
              <SelectContent>
                {(["starter", "pro", "scale", "enterprise"] as PlanTier[]).map(p => (
                  <SelectItem key={p} value={p}>{PLAN_LABELS[p]}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <SubscriptionPanel />
      </Card>

      {/* Stripe Subscriptions & Invoices */}
      <Card className="p-5 space-y-4">
        <div>
          <h3 className="font-medium">Stripe-Subscriptions & Rechnungen</h3>
          <p className="text-xs text-muted-foreground">Live-Daten aus Stripe für diese Organisation – Core-Tarif, Add-ons und alle Rechnungen.</p>
        </div>
        <OrgBillingDataPanel />
      </Card>

      {/* Addon card */}
      <Card className="p-5 space-y-4">
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-amber-600" />
            <h3 className="font-medium">Add-on · Marketing Analytics</h3>
          </div>
          <div className="flex items-center gap-2">
            {addonTier && (
              <Badge variant="outline" className="text-xs">
                Stufe: {ADDON_TIER_DEFAULTS[addonTier].label}
              </Badge>
            )}
            <Badge
              variant={addonStatus === "active" ? "default" : addonStatus === "pending" ? "secondary" : "outline"}
              className="text-xs"
            >
              {addonStatus === "active" ? "Aktiv" : addonStatus === "pending" ? "Anfrage offen" : addonStatus === "cancelled" ? "Gekündigt" : "Nicht gebucht"}
            </Badge>
            {addon && Number(addon.monthly_surcharge_pct) === 0 && (
              <Badge className="text-xs bg-emerald-600">Kostenfrei</Badge>
            )}
          </div>
        </div>

        <div className="grid sm:grid-cols-2 gap-3">
          <div>
            <label className="text-xs text-muted-foreground">Stufe</label>
            <Select
              value={addonTier ?? ""}
              onValueChange={(v) => setAddon.mutate({ tier: v as AddonTier, status: "active", free: org.is_internal_eskalator })}
            >
              <SelectTrigger><SelectValue placeholder="Stufe wählen" /></SelectTrigger>
              <SelectContent>
                {(["basis", "erweitert", "voll"] as AddonTier[]).map(t => (
                  <SelectItem key={t} value={t}>
                    {ADDON_TIER_DEFAULTS[t].label} – €{ADDON_TIER_DEFAULTS[t].flat_price_eur}/Mo. für 5 User, {ADDON_TIER_DEFAULTS[t].source_limit} Quellen, {ADDON_TIER_DEFAULTS[t].retention_days} Tage
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <label className="text-xs text-muted-foreground">Pauschal-Preis</label>
            <div className="text-sm py-2">
              {addon ? `€${Number((addon as any).flat_price_eur ?? 0)} / Monat (5 User) · +€${Number((addon as any).per_user_overage_eur ?? 0)} / Zusatz-User` : "—"}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {addonTier && (
            <>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setAddon.mutate({ tier: addonTier, status: "active", free: true })}
              >
                Kostenfrei aktivieren
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setAddon.mutate({ tier: addonTier, status: "active", free: false })}
              >
                Mit regulärem Preis aktivieren
              </Button>
              {addonStatus !== "cancelled" && (
                <Button
                  size="sm"
                  variant="destructive"
                  onClick={() => setAddon.mutate({ tier: null, status: "cancelled" })}
                >
                  Add-on kündigen
                </Button>
              )}
            </>
          )}
        </div>
      </Card>
    </div>
  );
}

function SubscriptionPanel() {
  const { subscription, loading, isActive } = useSubscription();
  const [busy, setBusy] = useState(false);

  const openPortal = async () => {
    setBusy(true);
    try {
      const url = await createPortalSession({
        data: {
          environment: getStripeEnvironment(),
          returnUrl: `${window.location.origin}/admin/billing`,
        },
      });
      if (url) window.open(url, "_blank", "noopener,noreferrer");
    } catch (e: any) {
      toast.error("Konnte Stripe-Portal nicht öffnen", { description: e?.message });
    } finally {
      setBusy(false);
    }
  };

  if (loading) return null;

  return (
    <div className="border-t pt-4 space-y-3">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="text-sm">
          <div className="font-medium">Stripe-Abo</div>
          {subscription ? (
            <div className="text-xs text-muted-foreground">
              Status: <span className="font-medium">{subscription.status}</span>
              {subscription.current_period_end && (
                <> · läuft bis {new Date(subscription.current_period_end).toLocaleDateString("de-DE")}</>
              )}
              {subscription.cancel_at_period_end && <> · gekündigt zum Periodenende</>}
            </div>
          ) : (
            <div className="text-xs text-muted-foreground">Noch kein aktives Stripe-Abo.</div>
          )}
        </div>
        <Button
          variant="outline"
          size="sm"
          disabled={busy || !subscription}
          onClick={openPortal}
        >
          {busy ? <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" /> : <ExternalLink className="h-3.5 w-3.5 mr-1" />}
          Zahlung & Kündigung verwalten
        </Button>
      </div>
      {!isActive && subscription && (
        <div className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-3 py-2">
          Dein Abo ist aktuell nicht aktiv. Bitte Zahlungsmethode prüfen.
        </div>
      )}
    </div>
  );
}
