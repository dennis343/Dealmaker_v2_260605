import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Bug, Lightbulb, MessageSquare, AlertTriangle, Loader2, ChevronRight, MessageCircle, Trash2, Paperclip, ExternalLink, CheckSquare, Square, User, Copy, Check } from "lucide-react";
import { useEffect } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "sonner";
import { format } from "date-fns";
import { de } from "date-fns/locale";

export const Route = createFileRoute("/_authenticated/admin/feedback")({ component: FeedbackAdmin });

const TYPE_META: Record<string, { icon: typeof Bug; label: string; color: string }> = {
  bug: { icon: Bug, label: "Fehler", color: "text-destructive" },
  feature_request: { icon: Lightbulb, label: "Wunsch", color: "text-amber-500" },
  other: { icon: MessageSquare, label: "Sonstiges", color: "text-muted-foreground" },
};

const STATUSES: { value: string; label: string }[] = [
  { value: "open", label: "Offen" },
  { value: "in_progress", label: "In Bearbeitung" },
  { value: "awaiting_user_check", label: "Bitte neu prüfen" },
  { value: "needs_rework", label: "Überarbeitung nötig" },
  { value: "resolved", label: "Behoben" },
  { value: "duplicate", label: "Duplikat" },
  { value: "closed", label: "Geschlossen" },
  { value: "wont_fix", label: "Wird nicht behoben" },
];
const STATUS_LABEL = Object.fromEntries(STATUSES.map((s) => [s.value, s.label]));

const SEVERITY_LABEL: Record<string, string> = {
  low: "Niedrig", medium: "Mittel", high: "Hoch", critical: "Kritisch",
};

function FeedbackAdmin() {
  const { hasPermission } = useAuth();
  const qc = useQueryClient();
  const [filter, setFilter] = useState<string>("all");
  const [activeId, setActiveId] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkStatus, setBulkStatus] = useState<string>("");

  const { data: items = [], isLoading } = useQuery({
    queryKey: ["admin_feedback_items"],
    queryFn: async () => (await supabase.from("feedback_items").select("*").order("created_at", { ascending: false }).limit(300)).data ?? [],
    enabled: hasPermission("manage_system_settings"),
  });

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const it of items as any[]) c[it.status] = (c[it.status] ?? 0) + 1;
    return c;
  }, [items]);

  const filtered = filter === "all" ? items : (items as any[]).filter((i) => i.status === filter);

  const filteredIds = (filtered as any[]).map((i) => i.id);
  const allSelected = filteredIds.length > 0 && filteredIds.every((id) => selected.has(id));
  const someSelected = selected.size > 0;

  const toggleOne = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };
  const toggleAll = () => {
    setSelected((prev) => {
      if (allSelected) {
        const next = new Set(prev);
        filteredIds.forEach((id) => next.delete(id));
        return next;
      }
      const next = new Set(prev);
      filteredIds.forEach((id) => next.add(id));
      return next;
    });
  };

  const bulkUpdate = useMutation({
    mutationFn: async (status: string) => {
      const ids = Array.from(selected);
      if (ids.length === 0) return;
      const { error } = await supabase.from("feedback_items").update({ status }).in("id", ids);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(`${selected.size} Meldungen aktualisiert`);
      qc.invalidateQueries({ queryKey: ["admin_feedback_items"] });
      qc.invalidateQueries({ queryKey: ["feedback_open_count"] });
      setSelected(new Set());
      setBulkStatus("");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const bulkDelete = useMutation({
    mutationFn: async () => {
      const ids = Array.from(selected);
      if (ids.length === 0) return;
      const { error } = await supabase.from("feedback_items").delete().in("id", ids);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(`${selected.size} Meldungen gelöscht`);
      qc.invalidateQueries({ queryKey: ["admin_feedback_items"] });
      qc.invalidateQueries({ queryKey: ["feedback_open_count"] });
      setSelected(new Set());
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (!hasPermission("manage_system_settings")) {
    return <Card className="p-6"><p className="text-sm">Keine Berechtigung für Bug-Reports.</p></Card>;
  }

  return (
    <Card className="p-4 sm:p-6 space-y-4">
      <div>
        <h3 className="text-lg font-semibold flex items-center gap-2"><Bug className="h-5 w-5" /> Feedback & Bugreports</h3>
        <p className="text-sm text-muted-foreground">Alle eingegangenen Meldungen. Tippe auf eine Meldung für Details. Mehrere auswählen für Sammelaktionen.</p>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant={filter === "all" ? "default" : "outline"} onClick={() => setFilter("all")}>
          Alle <Badge variant="secondary" className="ml-2">{items.length}</Badge>
        </Button>
        {STATUSES.map((s) => (
          <Button key={s.value} size="sm" variant={filter === s.value ? "default" : "outline"} onClick={() => setFilter(s.value)}>
            {s.label} <Badge variant="secondary" className="ml-2">{counts[s.value] ?? 0}</Badge>
          </Button>
        ))}
      </div>

      {isLoading ? (
        <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
      ) : filtered.length === 0 ? (
        <div className="text-sm text-muted-foreground py-8 text-center">
          <AlertTriangle className="h-8 w-8 mx-auto mb-2 opacity-50" /> Keine Meldungen in dieser Phase.
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2 rounded-md border bg-muted/30 p-2">
            <Button size="sm" variant="ghost" onClick={toggleAll} className="gap-2">
              {allSelected ? <CheckSquare className="h-4 w-4" /> : <Square className="h-4 w-4" />}
              {allSelected ? "Auswahl aufheben" : "Alle auswählen"}
            </Button>
            <span className="text-xs text-muted-foreground">{selected.size} ausgewählt</span>
            {someSelected && (
              <div className="flex flex-wrap items-center gap-2 ml-auto">
                <Select value={bulkStatus} onValueChange={(v) => { setBulkStatus(v); bulkUpdate.mutate(v); }}>
                  <SelectTrigger className="h-8 w-[200px]"><SelectValue placeholder="Status setzen …" /></SelectTrigger>
                  <SelectContent>
                    {STATUSES.map((s) => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}
                  </SelectContent>
                </Select>
                <Button size="sm" variant="outline" className="text-destructive"
                  onClick={() => { if (confirm(`${selected.size} Meldungen löschen?`)) bulkDelete.mutate(); }}
                  disabled={bulkDelete.isPending}>
                  <Trash2 className="h-4 w-4 mr-1" /> Löschen
                </Button>
              </div>
            )}
          </div>
          <div className="space-y-2">
            {filtered.map((it: any) => {
              const meta = TYPE_META[it.type] ?? TYPE_META.other;
              const Icon = meta.icon;
              const isChecked = selected.has(it.id);
              return (
                <Card key={it.id} className={`p-3 sm:p-4 space-y-2 transition ${isChecked ? "border-primary bg-primary/5" : "hover:border-primary"}`}>
                  <div className="flex items-start gap-3">
                    <div className="pt-1" onClick={(e) => e.stopPropagation()}>
                      <Checkbox checked={isChecked} onCheckedChange={() => toggleOne(it.id)} />
                    </div>
                    <button type="button" onClick={() => setActiveId(it.id)} className="flex-1 text-left space-y-2 min-w-0">
                      <div className="flex items-start justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-2 flex-wrap">
                          <Icon className={`h-4 w-4 ${meta.color}`} />
                          <span className="font-semibold">{it.title}</span>
                          <Badge variant="outline">{STATUS_LABEL[it.status] ?? it.status}</Badge>
                          {it.type === "bug" && <Badge variant="secondary">{SEVERITY_LABEL[it.severity] ?? it.severity}</Badge>}
                          {it.admin_response && <Badge variant="outline" className="gap-1"><MessageCircle className="h-3 w-3" /> Antwort</Badge>}
                        </div>
                        <div className="flex items-center gap-2 text-xs text-muted-foreground">
                          {format(new Date(it.created_at), "dd. MMM HH:mm", { locale: de })}
                          <ChevronRight className="h-4 w-4" />
                        </div>
                      </div>
                      <p className="text-sm text-foreground line-clamp-2 whitespace-pre-wrap">{it.description}</p>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                        <ReporterChip reporterId={it.reporter_id} />
                        {it.page_url && <span className="break-all">📍 {it.page_url}</span>}
                      </div>
                    </button>
                  </div>
                </Card>
              );
            })}
          </div>
        </>
      )}

      <FeedbackDetailDialog id={activeId} onClose={() => setActiveId(null)} />
    </Card>
  );
}

function FeedbackDetailDialog({ id, onClose }: { id: string | null; onClose: () => void }) {
  const qc = useQueryClient();

  const { data: item } = useQuery({
    queryKey: ["feedback_detail", id],
    enabled: !!id,
    queryFn: async () => {
      const { data } = await supabase.from("feedback_items").select("*").eq("id", id!).maybeSingle();
      return data;
    },
  });

  const { data: attachments = [] } = useQuery({
    queryKey: ["feedback_attachments", id],
    enabled: !!id,
    queryFn: async () => {
      const { data } = await supabase.from("feedback_attachments").select("*").eq("feedback_id", id!).order("created_at");
      if (!data) return [];
      const withUrls = await Promise.all(
        data.map(async (a: any) => {
          const { data: signed } = await supabase.storage.from("feedback-attachments").createSignedUrl(a.storage_path, 3600);
          return { ...a, url: signed?.signedUrl ?? null };
        })
      );
      return withUrls;
    },
  });

  const [status, setStatus] = useState<string>("");
  const [response, setResponse] = useState("");

  // Sync local state when item loads
  useMemo(() => {
    if (item) { setStatus(item.status); setResponse(item.admin_response ?? ""); }
  }, [item]);

  const update = useMutation({
    mutationFn: async () => {
      if (!id) return;
      const { error } = await supabase.from("feedback_items")
        .update({ status, admin_response: response || null })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Meldung aktualisiert");
      qc.invalidateQueries({ queryKey: ["admin_feedback_items"] });
      qc.invalidateQueries({ queryKey: ["feedback_detail", id] });
      qc.invalidateQueries({ queryKey: ["feedback_open_count"] });
      onClose();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const remove = useMutation({
    mutationFn: async () => {
      if (!id) return;
      const { error } = await supabase.from("feedback_items").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Meldung gelöscht");
      qc.invalidateQueries({ queryKey: ["admin_feedback_items"] });
      qc.invalidateQueries({ queryKey: ["feedback_open_count"] });
      onClose();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const meta = item ? (TYPE_META[item.type] ?? TYPE_META.other) : null;
  const Icon = meta?.icon ?? Bug;

  return (
    <Dialog open={!!id} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl w-[calc(100vw-1.5rem)] sm:w-full max-h-[92dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 pr-8">
            {meta && <Icon className={`h-5 w-5 ${meta.color}`} />}
            <span className="break-words">{item?.title ?? "Lädt …"}</span>
          </DialogTitle>
        </DialogHeader>
        {item && (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2 text-xs">
              <Badge variant="outline">{meta?.label}</Badge>
              {item.type === "bug" && <Badge variant="secondary">{SEVERITY_LABEL[item.severity]}</Badge>}
              <Badge variant="outline">{format(new Date(item.created_at), "dd.MM.yyyy HH:mm", { locale: de })}</Badge>
            </div>

            <div className="text-sm whitespace-pre-wrap bg-muted/40 rounded-md p-3">{item.description}</div>

            {item.page_url && (
              <a href={item.page_url} target="_blank" rel="noreferrer" className="text-xs text-primary inline-flex items-center gap-1 break-all hover:underline">
                <ExternalLink className="h-3 w-3 shrink-0" /> {item.page_url}
              </a>
            )}

            {attachments.length > 0 && (
              <div className="space-y-2">
                <div className="text-xs font-semibold flex items-center gap-1"><Paperclip className="h-3 w-3" /> Anhänge ({attachments.length})</div>
                <div className="grid sm:grid-cols-2 gap-2">
                  {attachments.map((a: any) => (
                    <a key={a.id} href={a.url ?? "#"} target="_blank" rel="noreferrer"
                      className="block rounded-md border bg-card overflow-hidden hover:border-primary transition">
                      {a.mime_type?.startsWith("image/") && a.url ? (
                        <img src={a.url} alt={a.original_filename} className="w-full h-32 object-cover" />
                      ) : (
                        <div className="p-3 text-xs"><Paperclip className="h-4 w-4 inline mr-1" />{a.original_filename}</div>
                      )}
                      <div className="px-2 py-1 text-[11px] text-muted-foreground truncate">{a.original_filename}</div>
                    </a>
                  ))}
                </div>
              </div>
            )}

            <ReporterDetail reporterId={item.reporter_id} />

            {Array.isArray(item.recent_errors) && item.recent_errors.length > 0 && (
              <ErrorCodesBlock errors={item.recent_errors as any[]} />
            )}

            {item.user_agent && (
              <details className="text-[11px] text-muted-foreground">
                <summary className="cursor-pointer">Browser-Info</summary>
                <p className="mt-1 break-all">{item.user_agent}</p>
              </details>
            )}

            <div className="space-y-2 border-t pt-4">
              <div>
                <label className="text-xs font-semibold">Status</label>
                <Select value={status} onValueChange={setStatus}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {STATUSES.map((s) => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className="text-xs font-semibold">Antwort an Reporter</label>
                <Textarea value={response} onChange={(e) => setResponse(e.target.value)} rows={3}
                  placeholder="Optionale Antwort, die der Reporter sieht …" />
              </div>
              <div className="flex flex-wrap justify-between gap-2 pt-2">
                <Button variant="outline" size="sm" onClick={() => remove.mutate()} disabled={remove.isPending}
                  className="text-destructive">
                  <Trash2 className="h-4 w-4 mr-1" /> Löschen
                </Button>
                <div className="flex gap-2 ml-auto">
                  <Button variant="outline" size="sm" onClick={onClose}>Abbrechen</Button>
                  <Button size="sm" onClick={() => update.mutate()} disabled={update.isPending}>
                    {update.isPending && <Loader2 className="h-4 w-4 mr-1 animate-spin" />} Speichern
                  </Button>
                </div>
              </div>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function useReporter(reporterId: string | null | undefined) {
  return useQuery({
    queryKey: ["feedback_reporter", reporterId],
    enabled: !!reporterId,
    staleTime: 60_000,
    queryFn: async () => {
      const [{ data: profile }, { data: member }] = await Promise.all([
        supabase.from("profiles").select("full_name").eq("id", reporterId!).maybeSingle(),
        supabase.from("organization_members").select("email").eq("user_id", reporterId!).limit(1).maybeSingle(),
      ]);
      return {
        name: (profile as any)?.full_name as string | null,
        email: (member as any)?.email as string | null,
      };
    },
  });
}

function ReporterChip({ reporterId }: { reporterId: string | null | undefined }) {
  const { data } = useReporter(reporterId);
  if (!reporterId) return null;
  const label = data?.name || data?.email || `${reporterId.slice(0, 8)}…`;
  return (
    <span className="inline-flex items-center gap-1">
      <User className="h-3 w-3" /> {label}
    </span>
  );
}

function ReporterDetail({ reporterId }: { reporterId: string | null | undefined }) {
  const { data } = useReporter(reporterId);
  if (!reporterId) return null;
  return (
    <div className="rounded-md border bg-muted/30 p-3 text-xs space-y-1">
      <div className="font-semibold flex items-center gap-1.5"><User className="h-3.5 w-3.5" /> Einreicher</div>
      <div className="text-foreground">{data?.name ?? "—"}</div>
      {data?.email && (
        <a href={`mailto:${data.email}`} className="text-primary hover:underline break-all">{data.email}</a>
      )}
      <div className="font-mono text-[10px] text-muted-foreground break-all">ID: {reporterId}</div>
    </div>
  );
}

function ErrorCodesBlock({ errors }: { errors: any[] }) {
  const [copied, setCopied] = useState<number | "all" | null>(null);
  useEffect(() => {
    if (copied === null) return;
    const t = setTimeout(() => setCopied(null), 1500);
    return () => clearTimeout(t);
  }, [copied]);

  const formatOne = (e: any) =>
    `[${e.scope ?? "unknown"}] ${e.message ?? ""}${e.timestamp ? ` @ ${e.timestamp}` : ""}${e.error_id ? ` (id: ${e.error_id})` : ""}${e.stack ? `\n${e.stack}` : ""}`;
  const copy = async (text: string, key: number | "all") => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      toast.success("In Zwischenablage kopiert");
    } catch {
      toast.error("Kopieren fehlgeschlagen");
    }
  };
  const allText = errors.map(formatOne).join("\n\n");

  return (
    <details className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-xs" open>
      <summary className="font-semibold text-destructive cursor-pointer flex items-center gap-1">
        <AlertTriangle className="h-3.5 w-3.5" /> Erkannte Fehlercodes der Seite ({errors.length})
      </summary>
      <div className="mt-2 space-y-2">
        <div className="flex justify-end">
          <Button type="button" size="sm" variant="outline" className="h-7 gap-1.5" onClick={() => copy(allText, "all")}>
            {copied === "all" ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
            Alle kopieren
          </Button>
        </div>
        {errors.map((e, i) => {
          const text = formatOne(e);
          return (
            <div key={i} className="rounded border bg-background p-2 space-y-1">
              <div className="flex items-start justify-between gap-2">
                <div className="font-mono break-all flex-1">
                  <span className="text-destructive">[{e.scope ?? "unknown"}]</span> {e.message}
                </div>
                <button
                  type="button"
                  onClick={() => copy(text, i)}
                  className="shrink-0 text-muted-foreground hover:text-foreground"
                  aria-label="Fehlercode kopieren"
                  title="Kopieren"
                >
                  {copied === i ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                </button>
              </div>
              {e.timestamp && (
                <div className="text-[10px] text-muted-foreground">
                  {e.timestamp}{e.url ? ` · ${e.url}` : ""}
                </div>
              )}
              {e.stack && (
                <pre className="text-[10px] font-mono whitespace-pre-wrap break-all text-muted-foreground max-h-32 overflow-auto">
                  {e.stack}
                </pre>
              )}
            </div>
          );
        })}
      </div>
    </details>
  );
}
