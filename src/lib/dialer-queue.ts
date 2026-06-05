// Handoff store for ad-hoc Power-Dialer queues from Pipeline / Leads list
const KEY = "power_dialer_queue";

export type DialerQueueMeta = { contactRowId?: string; campaignId?: string };

export type DialerQueue = {
  source: string; // e.g. "pipeline:Erstkontakt" or "campaign:Welcome Q4"
  ids: string[];
  /** Optional per-deal-id context (outreach campaign linkage). */
  meta?: Record<string, DialerQueueMeta>;
  createdAt: number;
};

export function setDialerQueue(q: Omit<DialerQueue, "createdAt">) {
  if (typeof window === "undefined") return;
  sessionStorage.setItem(KEY, JSON.stringify({ ...q, createdAt: Date.now() }));
}

export function consumeDialerQueue(): DialerQueue | null {
  if (typeof window === "undefined") return null;
  const raw = sessionStorage.getItem(KEY);
  if (!raw) return null;
  sessionStorage.removeItem(KEY);
  try { return JSON.parse(raw) as DialerQueue; } catch { return null; }
}
