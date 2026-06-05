// Lädt alle gebuchten Add-ons der aktuellen Organisation in einem Query.
// Wird in der Sidebar genutzt, um pro Modul den aktuell gebuchten Tarif
// anzuzeigen (statt einer generischen „Modul"-Markierung).
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import type { AddonTier, AddonStatus } from "@/hooks/useMarketingAnalyticsAddon";

export type AddonKey =
  | "marketing_analytics"
  | "call_intelligence"
  | "live_call_coach"
  | "offline_coaching";

export type OrgAddonRow = {
  addon_key: AddonKey;
  tier: AddonTier;
  status: AddonStatus;
};

const TIER_LABEL: Record<AddonTier, string> = {
  basis: "Basis",
  erweitert: "Erweitert",
  voll: "Voll",
};

const TIER_RANK: Record<AddonTier, number> = { basis: 1, erweitert: 2, voll: 3 };

export function tierLabel(tier: AddonTier): string {
  return TIER_LABEL[tier];
}

export function useOrgAddons() {
  const { membership } = useAuth();
  const orgId = membership?.organization_id ?? null;

  const query = useQuery<OrgAddonRow[]>({
    queryKey: ["org-addons", orgId],
    enabled: !!orgId,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("organization_addons")
        .select("addon_key, tier, status")
        .eq("organization_id", orgId!);
      if (error) throw error;
      return (data ?? []) as OrgAddonRow[];
    },
  });

  /** Höchster aktiver Tier über die angegebenen Add-on-Keys hinweg. */
  function activeTier(keys: AddonKey[]): AddonTier | null {
    const rows = (query.data ?? []).filter(
      (r) => keys.includes(r.addon_key) && r.status === "active",
    );
    if (rows.length === 0) return null;
    return rows.reduce<AddonTier>((best, r) =>
      TIER_RANK[r.tier] > TIER_RANK[best] ? r.tier : best,
    rows[0].tier);
  }

  return { ...query, activeTier };
}
