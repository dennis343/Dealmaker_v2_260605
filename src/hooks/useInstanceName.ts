// Hook für den dynamischen Instanz-Namen (org-spezifisch).
// Liest 'instance_name' und 'instance_subtitle' aus der `settings`-Tabelle der
// aktuellen Organisation. Fallback: "Dealmaker CRM".
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";

export function useInstanceName() {
  const { membership } = useAuth();
  const orgId = membership?.organization_id ?? null;
  const { data } = useQuery({
    queryKey: ["instance_name", orgId],
    enabled: !!orgId,
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("settings")
        .select("key, value")
        .eq("organization_id", orgId!)
        .in("key", ["instance_name", "instance_subtitle"]);
      if (error) throw error;
      const map: Record<string, string> = {};
      for (const row of data ?? []) {
        const v = row.value as any;
        map[row.key] = typeof v === "string" ? v : (v?.toString?.() ?? "");
      }
      return map;
    },
  });
  return {
    instanceName: data?.instance_name || "Dealmaker CRM",
    instanceSubtitle: data?.instance_subtitle || "",
  };
}
