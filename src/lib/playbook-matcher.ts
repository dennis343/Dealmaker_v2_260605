// Client-side playbook matcher mirroring supabase/functions/live-call-intelligence
// matchPlaybookEntry. Used for sub-second hint rendering before the AI snapshot
// arrives. The AI match still wins when it returns (it has acoustic context).

export type PlaybookEntryClient = {
  id: string;
  organization_id: string;
  playbook_id: string;
  objection_type: string;
  trigger_phrases: string[];
  responses: string[];
  status: string;
  playbooks?: { id: string; name: string; status: string } | null;
};

export type PlaybookMatchClient = {
  id: string;
  objection_type: string;
  trigger_matched: string;
  responses: string[];
  primary_response: string | null;
  playbook_id: string;
  playbook_name: string | null;
  score: number;
  source: "client" | "server";
};

export function buildCustomerWindowClient(text: string): string {
  const lines = (text || "").split(/\r?\n/);
  const customerLines: string[] = [];
  for (const ln of lines) {
    const m = ln.match(/^\s*(customer|kunde|client|sie|er|interessent)\s*:\s*(.*)$/i);
    if (m) customerLines.push(m[2]);
  }
  return (customerLines.length ? customerLines.join(" ") : text).toLowerCase();
}

export function matchPlaybookEntryClient(
  entries: PlaybookEntryClient[],
  customerWindow: string,
): PlaybookMatchClient | null {
  if (!entries.length || !customerWindow || customerWindow.length < 4) return null;
  const hits: { entry: PlaybookEntryClient; trigger: string; score: number }[] = [];
  for (const e of entries) {
    const triggers = Array.isArray(e.trigger_phrases) ? e.trigger_phrases : [];
    let best = "";
    for (const t of triggers) {
      const tl = String(t || "").toLowerCase();
      if (tl.length < 3) continue;
      if (customerWindow.includes(tl) && tl.length > best.length) best = tl;
    }
    if (!best) continue;
    hits.push({ entry: e, trigger: best, score: best.length });
  }
  if (!hits.length) return null;
  hits.sort((a, b) => b.score - a.score);
  const top = hits[0];
  const responses = Array.isArray(top.entry.responses) ? top.entry.responses : [];
  return {
    id: top.entry.id,
    objection_type: top.entry.objection_type,
    trigger_matched: top.trigger,
    responses: responses.slice(0, 4),
    primary_response: responses[0] ?? null,
    playbook_id: top.entry.playbook_id,
    playbook_name: top.entry.playbooks?.name ?? null,
    score: top.score,
    source: "client",
  };
}
