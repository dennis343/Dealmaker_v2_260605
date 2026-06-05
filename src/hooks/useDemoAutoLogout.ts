// useDemoAutoLogout — meldet Demo-User nach 30 Minuten Inaktivität automatisch ab.
// Hintergrund: Demo-Sitzungen werden oft offen liegengelassen. Damit niemand die
// Demo-Org dauerhaft beansprucht (Reset, Telefonie-Pseudonyme, Audit-Log) loggen
// wir inaktive Demo-Tabs sauber aus und leiten zur Login-Seite mit Hinweis zurück.
import { useEffect, useRef } from "react";
import { useAuth } from "@/lib/auth";
import { useIsDemoUser } from "@/hooks/useIsDemoUser";
import { toast } from "sonner";

const IDLE_LIMIT_MS = 30 * 60 * 1000; // 30 Minuten
const WARN_BEFORE_MS = 2 * 60 * 1000; // 2 Minuten Vorwarnung
const ACTIVITY_EVENTS = ["mousedown", "keydown", "touchstart", "scroll"] as const;

export function useDemoAutoLogout() {
  const isDemo = useIsDemoUser();
  const { signOut, user } = useAuth();
  const timeoutRef = useRef<number | null>(null);
  const warnRef = useRef<number | null>(null);
  const warnedRef = useRef(false);

  useEffect(() => {
    if (!isDemo || !user) return;

    const clearTimers = () => {
      if (timeoutRef.current != null) window.clearTimeout(timeoutRef.current);
      if (warnRef.current != null) window.clearTimeout(warnRef.current);
      timeoutRef.current = null;
      warnRef.current = null;
    };

    const schedule = () => {
      clearTimers();
      warnedRef.current = false;
      warnRef.current = window.setTimeout(() => {
        warnedRef.current = true;
        toast.warning("Demo-Sitzung wird in 2 Minuten wegen Inaktivität beendet.", {
          duration: 8000,
        });
      }, IDLE_LIMIT_MS - WARN_BEFORE_MS);
      timeoutRef.current = window.setTimeout(async () => {
        try {
          await signOut();
        } finally {
          if (typeof window !== "undefined") {
            const url = new URL(window.location.href);
            url.pathname = "/login";
            url.search = "?reason=demo-idle";
            window.location.replace(url.toString());
          }
        }
      }, IDLE_LIMIT_MS);
    };

    const onActivity = () => {
      // Wenn die Vorwarnung bereits raus ist, nicht mehr stillschweigend resetten —
      // sonst wundert sich der Nutzer warum die Toast-Meldung "verschwindet".
      if (warnedRef.current) toast.dismiss();
      schedule();
    };

    schedule();
    for (const evt of ACTIVITY_EVENTS) {
      window.addEventListener(evt, onActivity, { passive: true });
    }
    return () => {
      clearTimers();
      for (const evt of ACTIVITY_EVENTS) window.removeEventListener(evt, onActivity);
    };
  }, [isDemo, user, signOut]);
}
