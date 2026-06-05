// Mounts the LiveCallCoachingOverlay whenever the current user has an
// in-flight call_sessions row (status in_progress / ringing). Listens to
// realtime INSERT/UPDATE on call_sessions filtered by user_id so that the
// overlay appears as soon as startCallSession() creates the row.
import { useEffect, useState } from "react";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/integrations/supabase/client";
import { LiveCallCoachingOverlay } from "./LiveCallCoachingOverlay";

const ACTIVE = new Set(["ringing", "in_progress"]);

export function GlobalLiveCoachingMount() {
  const { user } = useAuth();
  const [sessionId, setSessionId] = useState<string | null>(null);

  useEffect(() => {
    if (!user) { setSessionId(null); return; }
    let cancelled = false;

    // Initial pickup of any active session
    supabase
      .from("call_sessions")
      .select("id, status")
      .eq("user_id", user.id)
      .in("status", ["ringing", "in_progress"])
      .order("started_at", { ascending: false })
      .limit(1)
      .maybeSingle()
      .then(({ data }) => { if (!cancelled && data?.id) setSessionId(data.id); });

    const ch = supabase
      .channel(`user-call-sessions:${user.id}`)
      .on("postgres_changes",
        { event: "*", schema: "public", table: "call_sessions", filter: `user_id=eq.${user.id}` },
        (payload) => {
          const row: any = payload.new ?? payload.old;
          if (!row) return;
          if (ACTIVE.has(row.status)) setSessionId(row.id);
          else if (sessionId === row.id) setSessionId(null);
        })
      .subscribe();
    return () => { cancelled = true; supabase.removeChannel(ch); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  if (!sessionId) return null;
  return <LiveCallCoachingOverlay sessionId={sessionId} onClose={() => setSessionId(null)} />;
}
