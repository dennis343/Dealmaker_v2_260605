import { useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Library, Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { importObjectionStarterPack } from "@/lib/objection-pack.functions";

type Row = {
  id: string;
  playbook_id: string;
  objection_type: string;
  trigger_phrases: string[];
  usage_count: number;
  helpful_count: number;
  unhelpful_count: number;
  status: string;
  playbook?: { name: string } | null;
};

export function KnowledgeBaseTab() {
  const { membership } = useAuth();
  const orgId = membership?.organization_id;
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<Row[]>([]);
  const [filter, setFilter] = useState("");
  const [importing, setImporting] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const importPack = useServerFn(importObjectionStarterPack);

  useEffect(() => {
    if (!orgId) return;
    setLoading(true);
    supabase
      .from("playbook_entries")
      .select("id, playbook_id, objection_type, trigger_phrases, usage_count, helpful_count, unhelpful_count, status, playbook:playbooks(name)")
      .eq("organization_id", orgId)
      .eq("status", "active")
      .order("usage_count", { ascending: false })
      .then(({ data, error }) => {
        if (error) console.error(error);
        setRows((data ?? []) as any);
        setLoading(false);
      });
  }, [orgId, reloadKey]);

  async function handleImportPack() {
    setImporting(true);
    try {
      const res = await importPack({ data: {} });
      if (res.inserted > 0) {
        toast.success(`${res.inserted} neue Varianten importiert (${res.skipped} bereits vorhanden)`);
        setReloadKey((k) => k + 1);
      } else {
        toast.info("Variantenpaket bereits vollständig vorhanden.");
      }
    } catch (e: any) {
      toast.error("Import fehlgeschlagen: " + (e?.message ?? "Unbekannt"));
    } finally {
      setImporting(false);
    }
  }

  const filtered = useMemo(() => {
    const q = filter.toLowerCase().trim();
    if (!q) return rows;
    return rows.filter((r) =>
      r.objection_type.includes(q) ||
      r.trigger_phrases.some((t) => t.toLowerCase().includes(q)) ||
      (r.playbook?.name ?? "").toLowerCase().includes(q),
    );
  }, [rows, filter]);

  const helpfulRate = (r: Row) => {
    const total = r.helpful_count + r.unhelpful_count;
    return total > 0 ? Math.round((r.helpful_count / total) * 100) : null;
  };

  return (
    <Card className="p-4 space-y-3">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2 text-sm font-medium">
          <Library className="h-4 w-4 text-primary" /> Wissensbasis ({rows.length} aktive Karten)
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" onClick={handleImportPack} disabled={importing}>
            {importing ? <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5 mr-1.5" />}
            Variantenpaket importieren
          </Button>
          <Input
            placeholder="Filter (Typ, Trigger, Playbook)…"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            className="max-w-xs"
          />
        </div>
      </div>
      {loading ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Lade …
        </div>
      ) : filtered.length === 0 ? (
        <p className="text-sm text-muted-foreground">Keine aktiven Einwand-Karten gefunden.</p>
      ) : (
        <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Typ</TableHead>
              <TableHead>Playbook</TableHead>
              <TableHead>Trigger</TableHead>
              <TableHead className="text-right">Genutzt</TableHead>
              <TableHead className="text-right">Hilfreich</TableHead>
              <TableHead className="text-right">Quote</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.map((r) => {
              const rate = helpfulRate(r);
              return (
                <TableRow key={r.id}>
                  <TableCell>
                    <Badge style={{ backgroundColor: "#DC2626", color: "white" }} className="text-[10px] uppercase">
                      {r.objection_type}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-xs">{r.playbook?.name ?? "—"}</TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-1 max-w-md">
                      {r.trigger_phrases.slice(0, 3).map((t, i) => (
                        <Badge key={i} variant="outline" className="text-[10px]">„{t}"</Badge>
                      ))}
                      {r.trigger_phrases.length > 3 && (
                        <Badge variant="outline" className="text-[10px]">+{r.trigger_phrases.length - 3}</Badge>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{r.usage_count}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    <span className="text-emerald-600">+{r.helpful_count}</span>
                    {" / "}
                    <span className="text-destructive">-{r.unhelpful_count}</span>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {rate === null ? "—" : (
                      <span className={rate >= 60 ? "text-emerald-600" : rate >= 40 ? "text-amber-600" : "text-destructive"}>
                        {rate}%
                      </span>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
        </div>
      )}
    </Card>
  );
}
