// VersionUpdateBanner — barrierearmes Erinnerungs-Pop-up unten rechts
// (mobil & Desktop). Pollt periodisch die Tabelle `app_versions` (RLS:
// authentifizierte Nutzer dürfen lesen) und zeigt sich, sobald serverseitig
// eine neuere Version freigegeben wurde als die aktuell geladene.
//
// Verbesserungen ggü. v1:
//  - A11y: role="dialog" + aria-modal=false, aria-labelledby/-describedby,
//    Fokus wandert beim Erscheinen auf den Aktualisieren-Button, ESC schließt,
//    sichtbare Focus-Rings, größere Touch-Ziele auf Mobile.
//  - Offline & Fehler: erkennt navigator.onLine + reagiert auf online/offline,
//    Exponential-Backoff bei Supabase-Fehlern, Status-Meldung im Banner.
//  - Performance: kein Polling, wenn Tab versteckt ist; sofortiger Re-Check
//    beim Tabwechsel zurück oder beim Wieder-Online-Gehen.
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { APP_VERSION } from "@/lib/version";
import { Button } from "@/components/ui/button";
import { Sparkles, X, RefreshCw, WifiOff, AlertTriangle } from "lucide-react";

const POLL_INTERVAL_MS = 60_000;
const MIN_BACKOFF_MS = 5_000;
const MAX_BACKOFF_MS = 5 * 60_000;
const DISMISS_KEY = "version-update:dismissed";

export function compareVersions(a: string, b: string): number {
  const pa = a.split(".").map((n) => parseInt(n, 10) || 0);
  const pb = b.split(".").map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const x = pa[i] ?? 0;
    const y = pb[i] ?? 0;
    if (x !== y) return x - y;
  }
  return 0;
}

type FetchState = "idle" | "ok" | "offline" | "error";

export function VersionUpdateBanner() {
  const [latest, setLatest] = useState<string | null>(null);
  const [summary, setSummary] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    try { return window.localStorage.getItem(DISMISS_KEY); } catch { return null; }
  });
  const [reloading, setReloading] = useState(false);
  const [fetchState, setFetchState] = useState<FetchState>("idle");

  // Refs für Polling-Steuerung & Fokus-Management
  const timerRef = useRef<number | null>(null);
  const backoffRef = useRef<number>(MIN_BACKOFF_MS);
  const inFlightRef = useRef<boolean>(false);
  const reloadButtonRef = useRef<HTMLButtonElement | null>(null);
  const previousActiveRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    let cancelled = false;

    const clearTimer = () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };

    const schedule = (delay: number) => {
      clearTimer();
      if (cancelled) return;
      timerRef.current = window.setTimeout(() => { void poll(); }, delay);
    };

    const poll = async () => {
      if (cancelled) return;
      // Tab versteckt? Dann nicht pollen — wird beim Visibility-Change neu
      // angestoßen. Spart Anfragen und entlastet den Backend-Pool.
      if (typeof document !== "undefined" && document.visibilityState === "hidden") {
        return;
      }
      // Offline? Direkt Status setzen, kein Request.
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        setFetchState("offline");
        return; // 'online'-Event triggert den nächsten Versuch
      }
      if (inFlightRef.current) return;
      inFlightRef.current = true;
      try {
        // 1) Tatsächlich DEPLOYTE Frontend-Version lesen (server-side APP_VERSION).
        //    Erst wenn diese > der im Browser geladenen APP_VERSION ist, ist ein
        //    Reload sinnvoll — vorher würde "Jetzt aktualisieren" denselben
        //    Bundle erneut laden und nichts ändern.
        const res = await fetch("/api/public/version", { cache: "no-store" });
        if (!res.ok) throw new Error(`version endpoint ${res.status}`);
        const { version: deployed } = (await res.json()) as { version?: string };
        if (cancelled) return;
        if (!deployed) throw new Error("no deployed version");

        // 2) Nur wenn deploy > geladene Version, Summary aus app_versions ziehen.
        if (compareVersions(deployed, APP_VERSION) > 0) {
          setLatest(deployed);
          const { data } = await supabase
            .from("app_versions")
            .select("version, summary")
            .eq("version", deployed)
            .maybeSingle();
          if (cancelled) return;
          setSummary(data?.summary ?? null);
        } else {
          setLatest(null);
          setSummary(null);
        }
        setFetchState("ok");
        backoffRef.current = MIN_BACKOFF_MS;
        schedule(POLL_INTERVAL_MS);
      } catch {
        if (cancelled) return;
        setFetchState("error");
        // Exponential Backoff, gedeckelt — nächster Check kommt zuverlässig.
        const next = Math.min(backoffRef.current * 2, MAX_BACKOFF_MS);
        backoffRef.current = next;
        schedule(next);
      } finally {
        inFlightRef.current = false;
      }
    };

    void poll();

    const onVisible = () => {
      if (document.visibilityState === "visible") {
        backoffRef.current = MIN_BACKOFF_MS;
        void poll();
      }
    };
    const onOnline = () => {
      backoffRef.current = MIN_BACKOFF_MS;
      void poll();
    };
    const onOffline = () => setFetchState("offline");

    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);

    return () => {
      cancelled = true;
      clearTimer();
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  const updateAvailable =
    !!latest &&
    compareVersions(latest, APP_VERSION) > 0 &&
    dismissed !== latest;

  // Fokus-Management: Beim Erscheinen merken, wo der Fokus war, und auf den
  // primären Aktionsbutton verschieben. Beim Schließen zurückgeben.
  useEffect(() => {
    if (!updateAvailable) return;
    previousActiveRef.current =
      (typeof document !== "undefined" ? (document.activeElement as HTMLElement | null) : null) ?? null;
    // Kleines Timeout, damit das Element sicher im DOM ist.
    const t = window.setTimeout(() => { reloadButtonRef.current?.focus(); }, 50);
    return () => {
      window.clearTimeout(t);
      const prev = previousActiveRef.current;
      if (prev && typeof prev.focus === "function") {
        try { prev.focus(); } catch { /* ignore */ }
      }
    };
  }, [updateAvailable]);

  if (!updateAvailable) return null;

  const handleReload = () => {
    setReloading(true);
    try { window.localStorage.removeItem(DISMISS_KEY); } catch {}
    if (typeof window !== "undefined") {
      try {
        const url = new URL(window.location.href);
        url.searchParams.set("v", latest!);
        window.location.replace(url.toString());
        return;
      } catch {
        window.location.reload();
      }
    }
  };

  const handleDismiss = () => {
    try { window.localStorage.setItem(DISMISS_KEY, latest!); } catch {}
    setDismissed(latest);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      handleDismiss();
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="false"
      aria-labelledby="version-update-title"
      aria-describedby="version-update-desc"
      onKeyDown={onKeyDown}
      className="fixed z-[60] bottom-3 right-3 left-3 sm:left-auto sm:bottom-4 sm:right-4 sm:max-w-sm rounded-lg border bg-card shadow-2xl p-3 flex items-start gap-3 focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2"
    >
      <div className="mt-0.5 shrink-0 rounded-full bg-primary/10 p-1.5" aria-hidden="true">
        <Sparkles className="h-4 w-4 text-primary" />
      </div>
      <div className="flex-1 min-w-0">
        <div id="version-update-title" className="text-sm font-medium leading-snug">
          Neue Version verfügbar
          <span className="ml-1.5 font-mono text-[11px] text-muted-foreground">v{latest}</span>
        </div>
        <p id="version-update-desc" className="mt-0.5 text-xs text-muted-foreground line-clamp-2">
          {summary ?? `Du nutzt v${APP_VERSION}. Bitte einmal aktualisieren, damit alle Funktionen frisch laden.`}
        </p>
        {(fetchState === "offline" || fetchState === "error") && (
          <p
            role="status"
            aria-live="polite"
            className="mt-1 flex items-center gap-1 text-[11px] text-amber-600 dark:text-amber-400"
          >
            {fetchState === "offline" ? (
              <><WifiOff className="h-3 w-3" aria-hidden="true" /> Offline – nächster Check sobald wieder verbunden.</>
            ) : (
              <><AlertTriangle className="h-3 w-3" aria-hidden="true" /> Backend nicht erreichbar – wir versuchen es erneut.</>
            )}
          </p>
        )}
        <div className="mt-2 flex items-center gap-1.5">
          <Button
            ref={reloadButtonRef}
            size="sm"
            className="h-8 text-xs gap-1.5 min-w-[44px]"
            onClick={handleReload}
            disabled={reloading}
            aria-label={`Auf Version ${latest} aktualisieren – Seite wird neu geladen`}
          >
            <RefreshCw className={`h-3 w-3 ${reloading ? "animate-spin" : ""}`} aria-hidden="true" />
            {reloading ? "Lade neu …" : "Jetzt aktualisieren"}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="h-8 text-xs min-w-[44px]"
            onClick={handleDismiss}
            aria-label="Update-Hinweis später erinnern"
          >
            Später
          </Button>
        </div>
      </div>
      <button
        type="button"
        onClick={handleDismiss}
        className="shrink-0 rounded p-1.5 text-muted-foreground hover:text-foreground hover:bg-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        aria-label="Update-Hinweis schließen"
      >
        <X className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  );
}
