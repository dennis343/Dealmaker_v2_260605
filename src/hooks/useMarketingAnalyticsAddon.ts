import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";

export type AddonTier = "basis" | "erweitert" | "voll";
export type AddonStatus = "pending" | "active" | "cancelled";

export type MarketingAnalyticsAddon = {
  id: string;
  tier: AddonTier;
  status: AddonStatus;
  source_limit: number;
  retention_days: number;
  monthly_surcharge_pct: number;
  flat_price_eur: number;
  per_user_overage_eur: number;
  included_seats: number;
  requested_at: string;
  activated_at: string | null;
  cancelled_at: string | null;
};

export const ADDON_TIER_DEFAULTS: Record<
  AddonTier,
  { source_limit: number; retention_days: number; label: string; flat_price_eur: number; per_user_overage_eur: number; included_seats: number }
> = {
  basis: { source_limit: 1, retention_days: 30, label: "Basis", flat_price_eur: 300, per_user_overage_eur: 60, included_seats: 5 },
  erweitert: { source_limit: 3, retention_days: 90, label: "Erweitert", flat_price_eur: 600, per_user_overage_eur: 120, included_seats: 5 },
  voll: { source_limit: 99, retention_days: 365, label: "Voll", flat_price_eur: 1000, per_user_overage_eur: 200, included_seats: 5 },
};

/** Returns the highest-feature module section a tier may use. */
export const TIER_MODULES: Record<AddonTier, string[]> = {
  basis: ["overview", "campaigns", "attribution"],
  erweitert: ["overview", "campaigns", "attribution", "funnel", "matrix", "costs"],
  voll: ["overview", "campaigns", "attribution", "funnel", "matrix", "costs", "webhook-log"],
};

export function useMarketingAnalyticsAddon() {
  const { membership } = useAuth();
  const orgId = membership?.organization_id;

  return useQuery<{ addon: MarketingAnalyticsAddon | null; tier: AddonTier | null }>({
    queryKey: ["marketing-analytics-addon", orgId],
    enabled: !!orgId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("organization_addons")
        .select("id, tier, status, source_limit, retention_days, monthly_surcharge_pct, flat_price_eur, per_user_overage_eur, included_seats, requested_at, activated_at, cancelled_at")
        .eq("organization_id", orgId!)
        .eq("addon_key", "marketing_analytics")
        .maybeSingle();
      if (error) throw error;
      const addon = (data as MarketingAnalyticsAddon | null) ?? null;
      const tier = addon && addon.status === "active" ? addon.tier : null;
      return { addon, tier };
    },
  });
}
