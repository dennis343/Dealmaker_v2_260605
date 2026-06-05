// Registers the service worker and (when enabled) subscribes the browser to
// Web Push, persisting the subscription so the server can wake the device on
// incoming calls — even when the tab is closed or the phone is locked.
//
// iOS note: only works for PWAs added to the Home Screen (iOS 16.4+).
import { useEffect, useState, useCallback } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  getVapidPublicKey,
  savePushSubscription,
  removePushSubscription,
} from "@/lib/push.functions";

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

async function getOrRegisterSW(): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return null;
  // Don't register inside Lovable preview iframes.
  try {
    if (window.self !== window.top) return null;
  } catch { return null; }
  const host = window.location.hostname;
  if (host.includes("id-preview--") || host.endsWith(".lovableproject.com")) return null;

  const existing = await navigator.serviceWorker.getRegistration("/sw.js");
  if (existing) return existing;
  try {
    return await navigator.serviceWorker.register("/sw.js", { scope: "/" });
  } catch (err) {
    console.error("[push] SW register failed", err);
    return null;
  }
}

export type PushStatus = "unsupported" | "blocked" | "denied" | "default" | "granted-no-sub" | "subscribed";

export function usePushSubscription(enabled: boolean) {
  const [status, setStatus] = useState<PushStatus>("default");
  const [busy, setBusy] = useState(false);
  const getKey = useServerFn(getVapidPublicKey);
  const save = useServerFn(savePushSubscription);
  const remove = useServerFn(removePushSubscription);

  const refresh = useCallback(async () => {
    if (typeof window === "undefined") return;
    if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
      setStatus("unsupported"); return;
    }
    if (Notification.permission === "denied") { setStatus("denied"); return; }
    const reg = await navigator.serviceWorker.getRegistration("/sw.js");
    if (!reg) { setStatus(Notification.permission === "granted" ? "granted-no-sub" : "default"); return; }
    const sub = await reg.pushManager.getSubscription();
    if (sub) setStatus("subscribed");
    else setStatus(Notification.permission === "granted" ? "granted-no-sub" : "default");
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  // Auto-subscribe when feature enabled + permission already granted.
  useEffect(() => {
    if (!enabled) return;
    if (typeof window === "undefined") return;
    if (!("Notification" in window) || Notification.permission !== "granted") return;
    void subscribe(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled]);

  const subscribe = useCallback(async (silent = false) => {
    if (busy) return;
    setBusy(true);
    try {
      const reg = await getOrRegisterSW();
      if (!reg) { setStatus("unsupported"); return; }
      let permission = Notification.permission;
      if (permission === "default") {
        permission = await Notification.requestPermission();
      }
      if (permission !== "granted") { setStatus(permission === "denied" ? "denied" : "default"); return; }

      // Already subscribed?
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        const { publicKey } = await getKey();
        if (!publicKey) { console.error("[push] no VAPID public key"); return; }
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(publicKey).buffer as ArrayBuffer,
        });
      }
      const json = sub.toJSON() as any;
      await save({
        data: {
          endpoint: sub.endpoint,
          p256dh: json.keys?.p256dh ?? "",
          auth: json.keys?.auth ?? "",
          userAgent: navigator.userAgent.slice(0, 500),
        },
      });
      setStatus("subscribed");
    } catch (err) {
      console.error("[push] subscribe failed", err);
      if (!silent) throw err;
    } finally {
      setBusy(false);
    }
  }, [busy, getKey, save]);

  const unsubscribe = useCallback(async () => {
    setBusy(true);
    try {
      const reg = await navigator.serviceWorker.getRegistration("/sw.js");
      const sub = await reg?.pushManager.getSubscription();
      if (sub) {
        try { await remove({ data: { endpoint: sub.endpoint } }); } catch { /* ignore */ }
        try { await sub.unsubscribe(); } catch { /* ignore */ }
      }
      setStatus(Notification.permission === "granted" ? "granted-no-sub" : "default");
    } finally {
      setBusy(false);
    }
  }, [remove]);

  return { status, busy, subscribe, unsubscribe, refresh };
}
