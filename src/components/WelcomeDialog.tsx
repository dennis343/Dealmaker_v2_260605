// Phase 5.4 — Erst-Login Welcome-Dialog.
// Zeigt einen einmaligen Begrüßungs-Dialog mit den nächsten 3-4 Schritten,
// abhängig von Rolle/Status. Persistiert pro User in localStorage.
import { useEffect, useState } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/lib/auth";
import { loadInstanceConfig } from "@/lib/instanceConfig";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Sparkles, Settings2, Plug, Users, UserPlus, ArrowRight, Check } from "lucide-react";

const STORAGE_PREFIX = "welcome:seen:";
const FORCE_OPEN_KEY = "welcome:force-open";

export function WelcomeDialog() {
  const { user, membership, hasPermission } = useAuth();
  const userId = user?.id;
  const orgId = membership?.organization_id;
  const path = useRouterState({ select: (s) => s.location.pathname });
  const [open, setOpen] = useState(false);

  const canManage = hasPermission("manage_system_settings");
  const canConnect = hasPermission("connect_personal_integrations") || canManage;
  const canInvite = hasPermission("manage_users");

  const { data: cfg } = useQuery({
    queryKey: ["instance-config", orgId],
    enabled: !!orgId,
    queryFn: () => loadInstanceConfig(orgId!),
    staleTime: 60_000,
  });

  const { data: conn } = useQuery({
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

  // Erst öffnen, wenn cfg geladen ist (und – falls relevant – auch conn-Status),
  // damit „erledigt"-Markierungen korrekt sind und der CTA nicht in falsche Richtung schickt.
  const dataReady = !!cfg && (!canConnect || conn !== undefined);

  useEffect(() => {
    if (!userId || !dataReady) return;
    if (path.startsWith("/login") || path.startsWith("/onboarding") || path.startsWith("/profile")) return;
    try {
      const forced = sessionStorage.getItem(FORCE_OPEN_KEY);
      if (forced) {
        sessionStorage.removeItem(FORCE_OPEN_KEY);
        setOpen(true);
        return;
      }
      const seen = localStorage.getItem(STORAGE_PREFIX + userId);
      if (!seen) setOpen(true);
    } catch {
      // localStorage unavailable — skip silently
    }
  }, [userId, path, dataReady]);

  const dismiss = () => {
    if (userId) {
      try { localStorage.setItem(STORAGE_PREFIX + userId, new Date().toISOString()); } catch {}
    }
    setOpen(false);
  };

  if (!userId) return null;

  const setupDone = !!cfg?.onboardingDone;
  const hasConnection =
    (conn?.email_status && conn.email_status !== "not_configured") ||
    !!conn?.google_oauth_email ||
    (conn?.telephony_status && conn.telephony_status !== "not_configured");

  const instanceName = cfg?.instanceName ?? "deinem CRM";

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) dismiss(); }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <div className="flex items-center gap-2 text-primary text-xs font-medium uppercase tracking-wide">
            <Sparkles className="h-3.5 w-3.5" /> Willkommen
          </div>
          <DialogTitle className="font-serif text-2xl">
            Schön, dass du da bist!
          </DialogTitle>
          <DialogDescription>
            Hier sind deine nächsten Schritte in {instanceName}.
          </DialogDescription>
        </DialogHeader>

        <ul className="space-y-2 text-sm">
          {canManage && (
            <Step
              done={setupDone}
              icon={<Settings2 className="h-4 w-4" />}
              title="Instanz einrichten"
              desc="Branding, Pipeline, KI-Prompt und Lead-Felder konfigurieren."
              to="/onboarding"
            />
          )}
          {canConnect && (
            <Step
              done={!!hasConnection}
              icon={<Plug className="h-4 w-4" />}
              title="Persönliche Tools verbinden"
              desc="E-Mail, Google Kalender oder Calendly verknüpfen."
              to="/profile"
            />
          )}
          {canInvite && (
            <Step
              done={false}
              icon={<UserPlus className="h-4 w-4" />}
              title="Team einladen"
              desc="Setter, Closer und Manager hinzufügen und Rollen vergeben."
              to="/admin/users"
            />
          )}
          <Step
            done={false}
            icon={<Users className="h-4 w-4" />}
            title="Erste Leads anlegen"
            desc="Direkt loslegen oder Bestandsdaten importieren."
            to="/leads"
          />
        </ul>

        <DialogFooter>
          <Button variant="ghost" onClick={dismiss}>Später</Button>
          <Button onClick={dismiss} asChild>
            <Link to={canManage && !setupDone ? "/onboarding" : canConnect && !hasConnection ? "/profile" : "/"}>
              Loslegen <ArrowRight className="ml-1 h-3.5 w-3.5" />
            </Link>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Step({ done, icon, title, desc, to }: { done: boolean; icon: React.ReactNode; title: string; desc: string; to: string }) {
  return (
    <li className="flex items-start gap-3 rounded-md border p-3">
      <div className={`mt-0.5 flex h-6 w-6 items-center justify-center rounded-full ${done ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400" : "bg-primary/10 text-primary"}`}>
        {done ? <Check className="h-3.5 w-3.5" /> : icon}
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <span className="font-medium">{title}</span>
          {done && <span className="text-[10px] uppercase tracking-wide text-emerald-600 dark:text-emerald-400">erledigt</span>}
        </div>
        <p className="text-xs text-muted-foreground">{desc}</p>
      </div>
      <Link to={to} className="text-primary text-xs hover:underline shrink-0 mt-1">Öffnen</Link>
    </li>
  );
}

/**
 * Markiert den Welcome-Dialog für die nächste Navigation als „erneut öffnen".
 * Aufruf z. B. aus dem Hilfe-Bereich, um den Onboarding-Dialog wieder anzuzeigen.
 */
export function requestWelcomeDialogReopen(userId?: string | null) {
  try {
    sessionStorage.setItem(FORCE_OPEN_KEY, "1");
    if (userId) localStorage.removeItem(STORAGE_PREFIX + userId);
  } catch {
    // storage unavailable — silently ignore
  }
}
