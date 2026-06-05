// Phase 4.7 — User-Connections-Nudge.
// Banner für eingeloggte User ohne aktive Verbindung (Email/Google/Calendly).
// Verlinkt direkt ins Profil. Nicht für Admins ohne Connect-Berechtigung blocken —
// jeder User kann seine eigenen Tools verbinden.
import { useQuery } from "@tanstack/react-query";
import { Link, useRouterState } from "@tanstack/react-router";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/integrations/supabase/client";
import { Plug, ArrowRight } from "lucide-react";

export function ConnectionsNudge() {
  const { user, membership, hasPermission } = useAuth();
  const userId = user?.id;
  const orgId = membership?.organization_id;
  const canConnect = hasPermission("connect_personal_integrations") || hasPermission("manage_system_settings");
  const path = useRouterState({ select: (s) => s.location.pathname });

  const { data } = useQuery({
    queryKey: ["user-connections-status", userId, orgId],
    enabled: !!userId && !!orgId && canConnect,
    queryFn: async () => {
      const { data } = await supabase
        .from("user_connections")
        .select("email_status, telephony_status, google_oauth_email")
        .eq("user_id", userId!)
        .eq("organization_id", orgId!)
        .maybeSingle();
      return data;
    },
    staleTime: 60_000,
  });

  if (!canConnect || data === undefined) return null;
  if (path.startsWith("/profile") || path.startsWith("/onboarding") || path.startsWith("/login")) return null;

  const hasAny =
    (data?.email_status && data.email_status !== "not_configured") ||
    !!data?.google_oauth_email ||
    (data?.telephony_status && data.telephony_status !== "not_configured");
  if (hasAny) return null;

  return (
    <div className="border-b border-amber-500/30 bg-amber-500/10 px-4 py-2 text-sm">
      <div className="mx-auto flex max-w-7xl items-center gap-3 flex-wrap">
        <Plug className="h-4 w-4 text-amber-600 dark:text-amber-400" />
        <span className="font-medium">Persönliche Verbindungen fehlen.</span>
        <span className="text-muted-foreground">Verbinde dein E-Mail-Konto, Google Kalender oder Calendly.</span>
        <Link to="/profile" className="ml-auto inline-flex items-center gap-1 rounded-md bg-amber-600 px-3 py-1 text-xs text-white hover:opacity-90">
          Jetzt einrichten <ArrowRight className="h-3 w-3" />
        </Link>
      </div>
    </div>
  );
}
