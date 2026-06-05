import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";

export function useOpenFeedbackCount() {
  const { membership, hasPermission } = useAuth();
  const qc = useQueryClient();
  const enabled = !!membership && hasPermission("manage_system_settings");

  const { data } = useQuery({
    queryKey: ["feedback_open_count"],
    enabled,
    queryFn: async () => {
      const { count } = await supabase
        .from("feedback_items")
        .select("id", { count: "exact", head: true })
        .eq("status", "open");
      return count ?? 0;
    },
    refetchInterval: 60_000,
  });

  useEffect(() => {
    if (!enabled) return;
    const ch = supabase
      .channel(`feedback_count_${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "feedback_items" },
        () => qc.invalidateQueries({ queryKey: ["feedback_open_count"] }));
    ch.subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [enabled, qc]);

  return enabled ? (data ?? 0) : 0;
}
