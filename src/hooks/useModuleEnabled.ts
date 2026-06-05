// Hook für org-weite Modul-Schaltbarkeit.
// Liest aus `settings`-Tabelle Schlüssel `module_<name>_enabled` (Wert: { enabled: boolean }).
// Default: aktiviert (true), damit Bestandskunden keinen Regressions-Verlust erleben.
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";

export type ModuleName = "sparring";

const SETTING_KEYS: Record<ModuleName, string> = {
  sparring: "module_sparring_enabled",
};

export function useModuleEnabled(module: ModuleName): { enabled: boolean; isLoading: boolean } {
  const { membership } = useAuth();
  const orgId = membership?.organization_id ?? null;
  const key = SETTING_KEYS[module];
  const { data, isLoading } = useQuery({
    queryKey: ["module-enabled", orgId, key],
    enabled: !!orgId,
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      const { data } = await supabase
        .from("settings")
        .select("value")
        .eq("organization_id", orgId!)
        .eq("key", key)
        .maybeSingle();
      const v = (data?.value ?? null) as { enabled?: boolean } | null;
      // Default: true (aktiviert), wenn nichts gespeichert ist.
      return v?.enabled !== false;
    },
  });
  return { enabled: data ?? true, isLoading };
}
