import { useCallback, useEffect, useState } from "react";

const LS_KEY = "telephony_use_central_from_v1";
const EVENT = "telephony_use_central_from_v1:change";

function read(): boolean {
  if (typeof window === "undefined") return false;
  return window.localStorage.getItem(LS_KEY) === "1";
}

/**
 * Geteilter Toggle „Zentrale Org-Nummer für ausgehende Anrufe nutzen".
 * - Persistiert in localStorage.
 * - Synchronisiert sich live über Komponenten (custom event) und Tabs (storage event).
 */
export function useCentralFrom(): [boolean, (next: boolean | ((v: boolean) => boolean)) => void] {
  const [value, setValue] = useState<boolean>(() => read());

  useEffect(() => {
    if (typeof window === "undefined") return;
    const onCustom = (e: Event) => setValue((e as CustomEvent<boolean>).detail);
    const onStorage = (e: StorageEvent) => { if (e.key === LS_KEY) setValue(e.newValue === "1"); };
    window.addEventListener(EVENT, onCustom);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(EVENT, onCustom);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  const update = useCallback((next: boolean | ((v: boolean) => boolean)) => {
    setValue((prev) => {
      const v = typeof next === "function" ? (next as (p: boolean) => boolean)(prev) : next;
      if (typeof window !== "undefined") {
        window.localStorage.setItem(LS_KEY, v ? "1" : "0");
        window.dispatchEvent(new CustomEvent(EVENT, { detail: v }));
      }
      return v;
    });
  }, []);

  return [value, update];
}
