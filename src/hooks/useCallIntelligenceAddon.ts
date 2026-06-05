import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import type { AddonTier, AddonStatus } from "@/hooks/useMarketingAnalyticsAddon";

export type CallIntelligenceAddon = {
  id: string;
  tier: AddonTier;
  status: AddonStatus;
  monthly_surcharge_pct: number;
  requested_at: string;
  activated_at: string | null;
  cancelled_at: string | null;
};

type AddonKey = "call_intelligence" | "live_call_coach" | "offline_coaching";

function makeAddonHook(addonKey: AddonKey, queryKey: string) {
  return function useAddon() {
    const { membership } = useAuth();
    const orgId = membership?.organization_id;
    return useQuery<{ addon: CallIntelligenceAddon | null; tier: AddonTier | null }>({
      queryKey: [queryKey, orgId],
      enabled: !!orgId,
      queryFn: async () => {
        const { data, error } = await supabase
          .from("organization_addons")
          .select("id, tier, status, monthly_surcharge_pct, requested_at, activated_at, cancelled_at")
          .eq("organization_id", orgId!)
          .eq("addon_key", addonKey as any)
          .maybeSingle();
        if (error) throw error;
        const addon = (data as any as CallIntelligenceAddon | null) ?? null;
        const tier = addon && addon.status === "active" ? addon.tier : null;
        return { addon, tier };
      },
    });
  };
}

// Legacy hook: returns active state if EITHER the legacy `call_intelligence`
// add-on OR one of the new split add-ons (2A live / 2B offline) is active.
// Keeps existing feature-gating callers working after the split.
export function useCallIntelligenceAddon() {
  const { membership } = useAuth();
  const orgId = membership?.organization_id;
  return useQuery<{ addon: CallIntelligenceAddon | null; tier: AddonTier | null }>({
    queryKey: ["call-intelligence-addon", orgId],
    enabled: !!orgId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("organization_addons")
        .select("id, tier, status, monthly_surcharge_pct, requested_at, activated_at, cancelled_at, addon_key")
        .eq("organization_id", orgId!)
        .in("addon_key", ["call_intelligence", "live_call_coach", "offline_coaching"] as any);
      if (error) throw error;
      const rows = (data ?? []) as any as (CallIntelligenceAddon & { addon_key: string })[];
      const active = rows.find((r) => r.status === "active") ?? null;
      const fallback = active ?? rows[0] ?? null;
      const tier = active ? active.tier : null;
      return { addon: fallback, tier };
    },
  });
}

export const useLiveCallCoachAddon = makeAddonHook("live_call_coach", "live-call-coach-addon");
export const useOfflineCoachingAddon = makeAddonHook("offline_coaching", "offline-coaching-addon");
