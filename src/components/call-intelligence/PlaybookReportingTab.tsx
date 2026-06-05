// Playbook reporting — aggregates which playbook entries get the most
// "hilfreich" ratings during live calls. Data source: playbook_entries
// (usage_count / helpful_count / unhelpful_count).
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Loader2, ThumbsUp, ThumbsDown, BarChart3 } from "lucide-react";

type EntryStat = {
  id: string;
  objection_type: string;
  trigger_phrases: string[];
  responses: string[];
  usage_count: number;
  helpful_count: number;
  unhelpful_count: number;
  playbook_name: string | null;
};

export function PlaybookReportingTab() {
  const { membership } = useAuth();
  const orgId = membership?.organization_id ?? null;
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<EntryStat[]>([]);

  useEffect(() => {
    if (!orgId) return;
    setLoading(true);
    supabase
      .from("playbook_entries")
      .select("id, objection_type, trigger_phrases, responses, usage_count, helpful_count, unhelpful_count, playbooks!inner(name)")
      .eq("organization_id", orgId)
      .then(({ data, error }) => {
        if (error) console.error(error);
        const mapped = (data ?? []).map((e: any) => ({
          id: e.id,
          objection_type: e.objection_type,
          trigger_phrases: e.trigger_phrases ?? [],
          responses: Array.isArray(e.responses) ? e.responses : [],
          usage_count: e.usage_count ?? 0,
          helpful_count: e.helpful_count ?? 0,
          unhelpful_count: e.unhelpful_count ?? 0,
          playbook_name: e.playbooks?.name ?? null,
        })) as EntryStat[];
        setRows(mapped);
        setLoading(false);
      });
  }, [orgId]);

  const topHelpful = useMemo(
    () => rows.slice().filter((r) => r.helpful_count > 0).sort((a, b) => b.helpful_count - a.helpful_count).slice(0, 10),
    [rows],
  );
  const topUnhelpful = useMemo(
    () => rows.slice().filter((r) => r.unhelpful_count > 0).sort((a, b) => b.unhelpful_count - a.unhelpful_count).slice(0, 10),
    [rows],
  );
  const byType = useMemo(() => {
    const m = new Map<string, { helpful: number; unhelpful: number; usage: number }>();
    for (const r of rows) {
      const cur = m.get(r.objection_type) ?? { helpful: 0, unhelpful: 0, usage: 0 };
      cur.helpful += r.helpful_count;
      cur.unhelpful += r.unhelpful_count;
      cur.usage += r.usage_count;
      m.set(r.objection_type, cur);
    }
    return Array.from(m.entries()).map(([type, v]) => ({ type, ...v })).sort((a, b) => b.helpful - a.helpful);
  }, [rows]);

  if (loading) {
    return (
      <Card className="p-6 flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Lade Reporting …
      </Card>
    );
  }

  if (rows.length === 0) {
    return (
      <Card className="p-6 text-sm text-muted-foreground">
        Noch keine Playbook-Einträge im Reporting. Sobald Verkäufer:innen Live-Antworten als „hilfreich" oder „unpassend" bewerten, erscheinen die Treiber hier.
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <Card className="p-4 space-y-3">
        <div className="flex items-center gap-2 text-sm font-medium">
          <BarChart3 className="h-4 w-4 text-primary" /> Pro Einwand-Typ
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {byType.map((t) => {
            const total = t.helpful + t.unhelpful;
            const rate = total > 0 ? Math.round((t.helpful / total) * 100) : 0;
            return (
              <div key={t.type} className="border rounded p-3 space-y-1">
                <div className="flex items-center justify-between">
                  <Badge variant="outline" className="uppercase text-[10px]">{t.type}</Badge>
                  <span className="text-[10px] text-muted-foreground">{t.usage}× verwendet</span>
                </div>
                <div className="text-2xl font-serif tabular-nums">{rate}%</div>
                <div className="text-[10px] text-muted-foreground">
                  <span className="text-emerald-600">+{t.helpful}</span> · <span className="text-destructive">-{t.unhelpful}</span>
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <RankList title="Top hilfreich" rows={topHelpful} mode="helpful" />
        <RankList title="Top unpassend" rows={topUnhelpful} mode="unhelpful" />
      </div>
    </div>
  );
}

function RankList({ title, rows, mode }: { title: string; rows: EntryStat[]; mode: "helpful" | "unhelpful" }) {
  const Icon = mode === "helpful" ? ThumbsUp : ThumbsDown;
  const accent = mode === "helpful" ? "text-emerald-600" : "text-destructive";
  return (
    <Card className="p-4 space-y-2">
      <div className="flex items-center gap-2 text-sm font-medium">
        <Icon className={`h-4 w-4 ${accent}`} /> {title}
      </div>
      {rows.length === 0 ? (
        <p className="text-xs text-muted-foreground">Noch keine Bewertungen.</p>
      ) : (
        <ol className="space-y-2">
          {rows.map((r, i) => {
            const total = r.helpful_count + r.unhelpful_count;
            const rate = total > 0 ? Math.round((r.helpful_count / total) * 100) : 0;
            const value = mode === "helpful" ? r.helpful_count : r.unhelpful_count;
            return (
              <li key={r.id} className="border rounded p-2 space-y-1">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-mono text-muted-foreground w-4">{i + 1}.</span>
                  <Badge variant="outline" className="uppercase text-[9px]">{r.objection_type}</Badge>
                  <span className={`ml-auto text-sm tabular-nums font-medium ${accent}`}>{value}</span>
                </div>
                <div className="text-xs leading-snug">{r.responses[0] ?? "—"}</div>
                <div className="flex items-center gap-2 text-[10px] text-muted-foreground">
                  {r.playbook_name && <span className="truncate">{r.playbook_name}</span>}
                  <span>· Trefferquote {rate}%</span>
                </div>
                {r.trigger_phrases.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {r.trigger_phrases.slice(0, 4).map((t, j) => (
                      <Badge key={j} variant="secondary" className="text-[9px]">„{t}"</Badge>
                    ))}
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </Card>
  );
}
