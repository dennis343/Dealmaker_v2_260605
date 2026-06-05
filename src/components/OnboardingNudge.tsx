// Phase 4.6 — Nudge-Banner: erinnert Admins, dass das Instanz-Setup noch offen ist.
import { useQuery } from "@tanstack/react-query";
import { Link, useRouterState } from "@tanstack/react-router";
import { useAuth } from "@/lib/auth";
import { loadInstanceConfig } from "@/lib/instanceConfig";
import { Sparkles, ArrowRight } from "lucide-react";

export function OnboardingNudge() {
  const { membership, hasPermission } = useAuth();
  const orgId = membership?.organization_id;
  const canManage = hasPermission("manage_system_settings");
  const path = useRouterState({ select: (s) => s.location.pathname });

  const { data } = useQuery({
    queryKey: ["instance-config", orgId],
    enabled: !!orgId && canManage,
    queryFn: () => loadInstanceConfig(orgId!),
    staleTime: 60_000,
  });

  if (!canManage || !data || data.onboardingDone) return null;
  if (path.startsWith("/onboarding") || path.startsWith("/login")) return null;

  return (
    <div className="border-b border-primary/30 bg-primary/10 px-4 py-2 text-sm text-foreground">
      <div className="mx-auto flex max-w-7xl items-center gap-3 flex-wrap">
        <Sparkles className="h-4 w-4 text-primary" />
        <span className="font-medium">Instanz-Setup ist noch offen.</span>
        <span className="text-muted-foreground">Konfiguriere Branding, Pipeline und KI-Prompt in 5 Schritten.</span>
        <Link to="/onboarding" className="ml-auto inline-flex items-center gap-1 rounded-md bg-primary px-3 py-1 text-xs text-primary-foreground hover:opacity-90">
          Setup starten <ArrowRight className="h-3 w-3" />
        </Link>
      </div>
    </div>
  );
}
