import { createContext, useCallback, useContext, useEffect, useMemo, useState, ReactNode } from "react";

export type CallType = "opening" | "setting" | "closing" | "discovery";

export type ActiveCall = {
  phone: string;
  caseId?: string | null;
  contactId?: string | null;
  /** Optionaler Verweis auf die bereits angelegte call_activities-Zeile, damit
   * Summary/Dauer/Ergebnis später diese Zeile aktualisieren statt eine neue
   * anzulegen. */
  callActivityId?: string | null;
  /** Zeile in public.telephony_calls — gesetzt, sobald der Anruf über die API
   * (z. B. Placetel) ausgelöst wurde. Wird vom „Auflegen"-Button genutzt, um den
   * Anbieter remote zum Beenden des Calls aufzufordern. */
  telephonyCallId?: string | null;
  /** Vor dem Anruf gewählter Typ (Opening/Setting/Closing/Discovery). */
  callType?: CallType | null;
  /** Vor dem Anruf gewähltes Live-Skript (überschreibt Default im Teleprompter). */
  scriptId?: string | null;
  startedAt: number;
  /** Stable session key per call — used to persist live-call-intelligence snapshots and resume the panel after refresh/minimize. */
  sessionKey: string;
};

type Ctx = {
  active: ActiveCall | null;
  startCall: (c: Omit<ActiveCall, "startedAt" | "sessionKey"> & { sessionKey?: string }) => void;
  endCall: () => void;
  /** Aktualisiert die laufende ActiveCall (z. B. um die telephony_call_id
   * nachzutragen, sobald die API geantwortet hat). */
  updateActive: (patch: Partial<ActiveCall>) => void;
};

const STORAGE_KEY = "anwalt.active_call.v1";
const MAX_AGE_MS = 4 * 60 * 60 * 1000; // 4h auto-expire

const ActiveCallContext = createContext<Ctx | null>(null);

function load(): ActiveCall | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ActiveCall;
    if (!parsed?.sessionKey || !parsed?.startedAt) return null;
    if (Date.now() - parsed.startedAt > MAX_AGE_MS) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function ActiveCallProvider({ children }: { children: ReactNode }) {
  const [active, setActive] = useState<ActiveCall | null>(() => load());

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (active) localStorage.setItem(STORAGE_KEY, JSON.stringify(active));
    else localStorage.removeItem(STORAGE_KEY);
  }, [active]);

  // Cross-tab sync: if another tab ends/starts a call, reflect it here too.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onStorage = (e: StorageEvent) => {
      if (e.key !== STORAGE_KEY) return;
      setActive(load());
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const startCall = useCallback<Ctx["startCall"]>((c) => {
    setActive({
      phone: c.phone,
      caseId: c.caseId ?? null,
      contactId: c.contactId ?? null,
      callActivityId: c.callActivityId ?? null,
      telephonyCallId: c.telephonyCallId ?? null,
      callType: c.callType ?? null,
      scriptId: c.scriptId ?? null,
      startedAt: Date.now(),
      sessionKey: c.sessionKey ?? (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`),
    });
  }, []);
  const endCall = useCallback(() => setActive(null), []);
  const updateActive = useCallback<Ctx["updateActive"]>((patch) => {
    setActive((prev) => (prev ? { ...prev, ...patch } : prev));
  }, []);
  const value = useMemo(() => ({ active, startCall, endCall, updateActive }), [active, startCall, endCall, updateActive]);
  return <ActiveCallContext.Provider value={value}>{children}</ActiveCallContext.Provider>;
}

export function useActiveCall(): Ctx {
  const ctx = useContext(ActiveCallContext);
  if (!ctx) {
    return { active: null, startCall: () => {}, endCall: () => {}, updateActive: () => {} };
  }
  return ctx;
}
