// Persönlicher Skript-Editor mit Versionierung & Freigabe-Workflow.
import { createFileRoute, Link, Outlet, useMatches } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { useEffect, useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Plus, Trash2, ChevronUp, ChevronDown, ScrollText, Building2, User, AlertCircle, Info, History, RotateCcw, CheckCircle2, FileEdit, BarChart3, Sparkles, Loader2, Undo2, GripVertical, Search, ChevronRight, X } from "lucide-react";
import { toast } from "sonner";
import { BUILTIN_MERGE_FIELDS, validateScriptBody, type CallScript, type ScriptSection, type MergeFieldIssue } from "@/lib/script-merge";
import { ScriptAssignmentsSection } from "@/components/scripts/ScriptAssignmentsSection";
import { SmartScriptPaste } from "@/components/scripts/SmartScriptPaste";

export const Route = createFileRoute("/_authenticated/admin/scripts")({
  component: ScriptsPage,
  head: () => ({ meta: [{ title: "Live-Skripte" }] }),
});

type ScriptVersion = {
  id: string;
  script_id: string;
  version_no: number;
  name: string;
  description: string | null;
  sections: ScriptSection[];
  change_note: string | null;
  status: "draft" | "pending_review" | "published" | "archived";
  published_at: string | null;
  created_at: string;
  created_by: string | null;
};

function ScriptsPage() {
  const matches = useMatches();
  const isChild = matches[matches.length - 1]?.routeId !== "/_authenticated/admin/scripts";
  if (isChild) return <Outlet />;
  return <ScriptsListView />;
}

function ScriptsListView() {
  const { user, membership } = useAuth();
  const orgId = membership?.organization_id;
  const isAdmin = ["Super Admin", "Admin"].includes(membership?.role_name ?? "");
  const qc = useQueryClient();
  const [activeId, setActiveId] = useState<string | null>(null);

  const { data: scripts } = useQuery({
    queryKey: ["my-scripts", orgId],
    enabled: !!orgId,
    queryFn: async () => {
      const { data } = await supabase
        .from("call_scripts" as any)
        .select("*")
        .eq("organization_id", orgId!)
        .order("user_id", { nullsFirst: false })
        .order("name");
      return ((data ?? []) as unknown as (CallScript & { current_version_no?: number; published_version_no?: number | null })[]);
    },
  });

  const { data: customKeys } = useQuery({
    queryKey: ["cfd-keys", orgId],
    enabled: !!orgId,
    queryFn: async () => {
      const { data } = await supabase
        .from("custom_field_definitions")
        .select("field_key, label")
        .eq("organization_id", orgId!)
        .eq("entity", "deal")
        .eq("is_active", true)
        .order("position");
      return (data ?? []) as { field_key: string; label: string }[];
    },
  });

  const active = useMemo(() => scripts?.find((s) => s.id === activeId) ?? null, [scripts, activeId]);

  const createScript = useMutation({
    mutationFn: async () => {
      if (!isAdmin) throw new Error("Skripte können nur von Admins angelegt werden.");
      const { data, error } = await (supabase.from("call_scripts" as any).insert({
        organization_id: orgId!,
        user_id: null,
        name: "Org-Skript",
        script_type: "setting",
        sections: [
          { id: crypto.randomUUID(), title: "Eröffnung", body: "Hallo {{first_name}}, schön dass es klappt.", trigger_keywords: [], goal: "Vertrauen aufbauen" },
          { id: crypto.randomUUID(), title: "Bedarf", body: "Was war für Sie der Auslöser, sich mit dem Thema {{occasion}} zu beschäftigen?", trigger_keywords: ["wieso", "warum"], goal: "Pain identifizieren" },
          { id: crypto.randomUUID(), title: "Abschluss", body: "Lassen Sie uns einen festen Termin reservieren — Donnerstag oder Freitag?", trigger_keywords: ["termin"], goal: "Termin sichern" },
        ],
        is_active: true,
        is_default: false,
        created_by: user!.id,
      }).select("id").single() as any);
      if (error) throw error;
      const id = (data as { id: string }).id;
      // initiale v1 anlegen
      await (supabase.from("call_script_versions" as any).insert({
        organization_id: orgId!,
        script_id: id,
        version_no: 1,
        name: "Org-Skript",
        sections: [],
        change_note: "Initiale Version",
        status: "published",
        created_by: user!.id,
        published_at: new Date().toISOString(),
        published_by: user!.id,
      }) as any);
      return id;
    },
    onSuccess: (id) => {
      toast.success("Skript angelegt");
      setActiveId(id);
      qc.invalidateQueries({ queryKey: ["my-scripts"] });
    },
    onError: (e: any) => toast.error(e.message),
  });

  const deleteScript = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("call_scripts" as any).delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Gelöscht"); setActiveId(null); qc.invalidateQueries({ queryKey: ["my-scripts"] }); },
    onError: (e: any) => toast.error(e.message),
  });

  // ============================================================
  // KI-Skript-Generator (aus Top-Calls)
  // ============================================================
  const [genOpen, setGenOpen] = useState(false);
  const [genCallType, setGenCallType] = useState<"setting" | "closing" | "discovery" | "custom">("setting");

  const generateFromCalls = useMutation({
    mutationFn: async () => {
      if (!isAdmin) throw new Error("KI-Vorschläge können nur von Admins angelegt werden.");

      const { data: r, error } = await supabase.functions.invoke("script-suggest-from-calls", {
        body: { call_type: genCallType, max_calls: 6 },
      });
      if (error) throw new Error(error.message);
      const res = r as any;
      if (!res?.ok) throw new Error(res?.error ?? "KI-Generator fehlgeschlagen");

      const sections = (res.sections ?? []).map((s: any) => ({
        id: s.id ?? crypto.randomUUID(),
        title: s.title,
        body: s.body,
        goal: s.goal ?? "",
        trigger_keywords: Array.isArray(s.trigger_keywords) ? s.trigger_keywords : [],
      }));
      if (sections.length === 0) throw new Error("Keine Sektionen erhalten.");

      // Skript anlegen (Draft, nicht published)
      const { data: created, error: insErr } = await (supabase
        .from("call_scripts" as any)
        .insert({
          organization_id: orgId!,
          user_id: null,
          name: `${res.name ?? "KI-Vorschlag"} (Draft)`,
          script_type: res.script_type ?? genCallType,
          sections,
          is_active: true,
          is_default: false,
          created_by: user!.id,
        })
        .select("id")
        .single() as any);
      if (insErr) throw insErr;
      const id = (created as { id: string }).id;

      // v1 als DRAFT (nicht published) protokollieren
      await (supabase.from("call_script_versions" as any).insert({
        organization_id: orgId!,
        script_id: id,
        version_no: 1,
        name: `${res.name ?? "KI-Vorschlag"} (Draft)`,
        sections,
        change_note: `KI-Vorschlag aus ${res.source_call_count ?? 0} Top-Calls. ${res.rationale ?? ""}`.trim(),
        status: "draft",
        created_by: user!.id,
      }) as any);

      return { id, count: sections.length, sourceCalls: res.source_call_count ?? 0 };
    },
    onSuccess: (r) => {
      toast.success(`KI-Entwurf mit ${r.count} Sektionen erstellt (aus ${r.sourceCalls} Top-Calls).`);
      setActiveId(r.id);
      setGenOpen(false);
      qc.invalidateQueries({ queryKey: ["my-scripts"] });
    },
    onError: (e: any) => toast.error(e.message ?? "KI-Generator fehlgeschlagen"),
  });

  const allMergeFields = useMemo(() => {
    const map = new Map<string, string>();
    BUILTIN_MERGE_FIELDS.forEach((f) => map.set(f.key, f.label));
    (customKeys ?? []).forEach((c) => map.set(c.field_key, c.label));
    return [...map.entries()].map(([key, label]) => ({ key, label }));
  }, [customKeys]);

  const [scriptFilter, setScriptFilter] = useState("");
  const filteredScripts = useMemo(() => {
    const q = scriptFilter.trim().toLowerCase();
    if (!q) return scripts ?? [];
    return (scripts ?? []).filter((s) => s.name.toLowerCase().includes(q));
  }, [scripts, scriptFilter]);

  return (
    <div className="p-4 sm:p-6 max-w-[1600px] mx-auto space-y-5">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h1 className="font-serif text-2xl flex items-center gap-2"><ScrollText className="h-5 w-5" /> Live-Skripte</h1>
          <p className="text-sm text-muted-foreground mt-1 max-w-2xl">
            Lege organisationsweite Setting- oder Closing-Skripte an. Sie sind für alle Nutzer in der Organisation sichtbar.
            Jede Änderung wird als eigene Version gespeichert, kann als Entwurf bleiben oder veröffentlicht werden — Rollback jederzeit möglich.
          </p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <Link to="/_authenticated/admin/scripts/analytics">
            <Button size="sm" variant="ghost"><BarChart3 className="h-3.5 w-3.5 mr-1" />Performance</Button>
          </Link>
          <Button
            size="sm"
            variant="outline"
            onClick={() => setGenOpen(true)}
            title="Skript-Sektionen aus den letzten gewonnenen Calls automatisch vorschlagen lassen"
          >
            <Sparkles className="h-3.5 w-3.5 mr-1" />Aus Top-Calls
          </Button>
          {isAdmin && (
            <Button size="sm" onClick={() => createScript.mutate()}>
              <Building2 className="h-3.5 w-3.5 mr-1" />Org-Skript anlegen
            </Button>
          )}
        </div>
      </div>

      <Dialog open={genOpen} onOpenChange={(o) => !generateFromCalls.isPending && setGenOpen(o)}>
        <DialogContent className="sm:max-w-[460px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Sparkles className="h-4 w-4" /> KI-Skript aus Top-Calls
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 text-sm">
            <p className="text-muted-foreground text-xs leading-relaxed">
              Die KI analysiert die letzten gewonnenen Telefonate (sofern dir die Aufzeichnungen
              zugänglich sind) und destilliert daraus 4–7 wiederverwendbare Sektionen mit
              Trigger-Phrasen und Merge-Feldern. Das Ergebnis wird als <strong>Draft</strong> angelegt —
              du veröffentlichst, sobald du es geprüft hast.
            </p>
            <div>
              <Label className="text-xs">Skript-Typ</Label>
              <Select value={genCallType} onValueChange={(v) => setGenCallType(v as typeof genCallType)}>
                <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="setting" className="text-xs">Setting</SelectItem>
                  <SelectItem value="closing" className="text-xs">Closing</SelectItem>
                  <SelectItem value="discovery" className="text-xs">Discovery</SelectItem>
                  <SelectItem value="custom" className="text-xs">Custom</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <p className="text-[10px] text-muted-foreground">
              Skripte werden organisationsweit angelegt und stehen allen Nutzern zur Verfügung.
            </p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setGenOpen(false)} disabled={generateFromCalls.isPending}>
              Abbrechen
            </Button>
            <Button onClick={() => generateFromCalls.mutate()} disabled={generateFromCalls.isPending}>
              {generateFromCalls.isPending ? (
                <><Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />Generiert …</>
              ) : (
                <><Sparkles className="h-3.5 w-3.5 mr-1" />Vorschlag erstellen</>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <div className="grid lg:grid-cols-[280px_1fr] gap-4 items-start">
        <Card className="p-2 lg:sticky lg:top-4 self-start">
          <div className="px-2 py-1 flex items-center gap-2">
            <div className="text-[10px] uppercase text-muted-foreground flex-1">Vorhanden ({scripts?.length ?? 0})</div>
          </div>
          <div className="relative px-1 pb-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              value={scriptFilter}
              onChange={(e) => setScriptFilter(e.target.value)}
              placeholder="Skript suchen …"
              className="h-7 pl-7 pr-7 text-xs"
            />
            {scriptFilter && (
              <button
                type="button"
                aria-label="Filter löschen"
                onClick={() => setScriptFilter("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          <ul className="space-y-0.5 max-h-[calc(100vh-220px)] overflow-y-auto">
            {filteredScripts.map((s) => (
              <li key={s.id}>
                <button
                  onClick={() => setActiveId(s.id)}
                  className={`w-full text-left px-2 py-1.5 rounded text-sm flex items-center gap-2 ${activeId === s.id ? "bg-muted" : "hover:bg-muted/50"}`}
                >
                  {s.user_id ? <User className="h-3.5 w-3.5 shrink-0 text-muted-foreground" /> : <Building2 className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />}
                  <span className="truncate flex-1">{s.name}</span>
                  {s.published_version_no != null && (
                    <Badge variant="outline" className="text-[9px]">v{s.published_version_no}</Badge>
                  )}
                </button>
              </li>
            ))}
            {!filteredScripts.length && (
              <li className="px-2 py-3 text-xs text-muted-foreground">
                {scriptFilter ? "Keine Treffer." : "Noch keine Skripte."}
              </li>
            )}
          </ul>
        </Card>

        {active ? (
          <ScriptEditor
            key={active.id}
            initial={active}
            mergeFields={allMergeFields}
            canEditOrg={isAdmin}
            currentUserId={user!.id}
            orgId={orgId!}
            onDelete={() => { if (confirm("Skript wirklich löschen?")) deleteScript.mutate(active.id); }}
          />
        ) : (
          <Card className="p-6 text-center text-sm text-muted-foreground">
            Wähle links ein Skript oder lege ein neues an.
          </Card>
        )}
      </div>
    </div>
  );
}

function ScriptEditor({
  initial, mergeFields, canEditOrg, currentUserId, orgId, onDelete,
}: {
  initial: CallScript & { current_version_no?: number; published_version_no?: number | null };
  mergeFields: { key: string; label: string }[];
  canEditOrg: boolean;
  currentUserId: string;
  orgId: string;
  onDelete: () => void;
}) {
  const qc = useQueryClient();
  const [s, setS] = useState<CallScript>(initial);
  const isOrg = s.user_id === null;
  const isReadOnly = isOrg && !canEditOrg;
  const knownKeys = useMemo(() => new Set(mergeFields.map((f) => f.key)), [mergeFields]);
  useEffect(() => { setS(initial); }, [initial.id]);

  const sectionIssues = useMemo<MergeFieldIssue[][]>(
    () => s.sections.map((sec) => validateScriptBody(sec.body, knownKeys)),
    [s.sections, knownKeys],
  );
  const allIssues = sectionIssues.flat();
  const blockingCount = allIssues.filter((i) => i.kind === "invalid_syntax" || i.kind === "empty").length;
  const unknownKeys = Array.from(new Set(allIssues.filter((i) => i.kind === "unknown").map((i) => i.key)));

  const update = <K extends keyof CallScript>(k: K, v: CallScript[K]) => setS({ ...s, [k]: v });
  const updateSection = (idx: number, patch: Partial<ScriptSection>) =>
    setS({ ...s, sections: s.sections.map((sec, i) => (i === idx ? { ...sec, ...patch } : sec)) });
  const moveSection = (idx: number, dir: -1 | 1) => {
    const next = [...s.sections];
    const j = idx + dir;
    if (j < 0 || j >= next.length) return;
    [next[idx], next[j]] = [next[j], next[idx]];
    setS({ ...s, sections: next });
  };
  const addSection = () => {
    const id = crypto.randomUUID();
    setS({ ...s, sections: [...s.sections, { id, title: "Neue Sektion", body: "", trigger_keywords: [], goal: "" }] });
    setOpenSections((prev) => ({ ...prev, [id]: true }));
  };
  const removeSection = (idx: number) => setS({ ...s, sections: s.sections.filter((_, i) => i !== idx) });
  const reorderSection = (fromIdx: number, toIdx: number) => {
    if (fromIdx === toIdx) return;
    const next = [...s.sections];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    setS({ ...s, sections: next });
  };

  // Accordion + Drag State
  const [openSections, setOpenSections] = useState<Record<string, boolean>>(() => {
    const init: Record<string, boolean> = {};
    if (initial.sections[0]) init[initial.sections[0].id] = true;
    return init;
  });
  const toggleSection = (id: string) => setOpenSections((p) => ({ ...p, [id]: !p[id] }));
  const allOpen = s.sections.length > 0 && s.sections.every((sec) => openSections[sec.id]);
  const setAllOpen = (open: boolean) => {
    const next: Record<string, boolean> = {};
    s.sections.forEach((sec) => { next[sec.id] = open; });
    setOpenSections(next);
  };
  const [dragSectionId, setDragSectionId] = useState<string | null>(null);

  // Dirty-Tracking
  const isDirty = useMemo(
    () => JSON.stringify({ name: s.name, description: s.description, sections: s.sections, script_type: s.script_type, is_default: s.is_default })
      !== JSON.stringify({ name: initial.name, description: initial.description, sections: initial.sections, script_type: initial.script_type, is_default: initial.is_default }),
    [s, initial],
  );

  // Versionsverlauf
  const { data: versions } = useQuery<ScriptVersion[]>({
    queryKey: ["script-versions", s.id],
    queryFn: async () => {
      const { data } = await supabase
        .from("call_script_versions" as any)
        .select("*")
        .eq("script_id", s.id)
        .order("version_no", { ascending: false });
      return ((data ?? []) as unknown as ScriptVersion[]);
    },
  });

  const nextVersionNo = (versions?.[0]?.version_no ?? initial.current_version_no ?? 1) + 1;

  // Save: legt neue Version an. Modus: 'draft' | 'published'.
  const [saveDialog, setSaveDialog] = useState<null | "draft" | "published">(null);
  const [changeNote, setChangeNote] = useState("");

  const saveMutation = useMutation({
    mutationFn: async (mode: "draft" | "published") => {
      if (mode === "published" && blockingCount > 0) {
        throw new Error(`${blockingCount} Syntax-Fehler — bitte erst beheben.`);
      }
      const versionNo = nextVersionNo;
      const { error: vErr } = await (supabase.from("call_script_versions" as any).insert({
        organization_id: orgId,
        script_id: s.id,
        version_no: versionNo,
        name: s.name,
        description: s.description,
        sections: s.sections,
        change_note: changeNote.trim() || null,
        status: mode,
        created_by: currentUserId,
        published_at: mode === "published" ? new Date().toISOString() : null,
        published_by: mode === "published" ? currentUserId : null,
      }) as any);
      if (vErr) throw vErr;
      // Bei Publish auch das Head-Skript aktualisieren (das nutzt der Teleprompter).
      if (mode === "published") {
        const { error } = await supabase.from("call_scripts" as any).update({
          name: s.name,
          script_type: s.script_type,
          description: s.description,
          sections: s.sections,
          is_default: s.is_default,
          is_active: s.is_active,
          current_version_no: versionNo,
          published_version_no: versionNo,
        }).eq("id", s.id);
        if (error) throw error;
      } else {
        await supabase.from("call_scripts" as any).update({ current_version_no: versionNo }).eq("id", s.id);
      }
      return { versionNo, mode };
    },
    onSuccess: ({ mode, versionNo }) => {
      toast.success(mode === "published" ? `Veröffentlicht als v${versionNo}` : `Entwurf v${versionNo} gespeichert`);
      setSaveDialog(null);
      setChangeNote("");
      qc.invalidateQueries({ queryKey: ["script-versions", s.id] });
      qc.invalidateQueries({ queryKey: ["my-scripts"] });
      qc.invalidateQueries({ queryKey: ["call-scripts"] });
    },
    onError: (e: any) => toast.error(e.message),
  });

  const rollback = useMutation({
    mutationFn: async (v: ScriptVersion) => {
      const versionNo = nextVersionNo;
      const { error: vErr } = await (supabase.from("call_script_versions" as any).insert({
        organization_id: orgId,
        script_id: s.id,
        version_no: versionNo,
        name: v.name,
        description: v.description,
        sections: v.sections,
        change_note: `Rollback auf v${v.version_no}`,
        status: "published",
        created_by: currentUserId,
        published_at: new Date().toISOString(),
        published_by: currentUserId,
      }) as any);
      if (vErr) throw vErr;
      const { error } = await supabase.from("call_scripts" as any).update({
        name: v.name,
        description: v.description,
        sections: v.sections,
        current_version_no: versionNo,
        published_version_no: versionNo,
      }).eq("id", s.id);
      if (error) throw error;
      return versionNo;
    },
    onSuccess: (versionNo) => {
      toast.success(`Rollback erfolgreich — neue v${versionNo} veröffentlicht`);
      qc.invalidateQueries({ queryKey: ["script-versions", s.id] });
      qc.invalidateQueries({ queryKey: ["my-scripts"] });
      qc.invalidateQueries({ queryKey: ["call-scripts"] });
    },
    onError: (e: any) => toast.error(e.message),
  });

  const loadIntoEditor = (v: ScriptVersion) => {
    setS({ ...s, name: v.name, description: v.description, sections: v.sections });
    toast.info(`v${v.version_no} in den Editor geladen — du kannst sie als neue Version speichern.`);
  };

  const publishDraft = useMutation({
    mutationFn: async (v: ScriptVersion) => {
      const { error: vErr } = await supabase
        .from("call_script_versions" as any)
        .update({ status: "published", published_at: new Date().toISOString(), published_by: currentUserId })
        .eq("id", v.id);
      if (vErr) throw vErr;
      const { error } = await supabase.from("call_scripts" as any).update({
        name: v.name,
        description: v.description,
        sections: v.sections,
        current_version_no: v.version_no,
        published_version_no: v.version_no,
      }).eq("id", s.id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Entwurf veröffentlicht");
      qc.invalidateQueries({ queryKey: ["script-versions", s.id] });
      qc.invalidateQueries({ queryKey: ["my-scripts"] });
      qc.invalidateQueries({ queryKey: ["call-scripts"] });
    },
    onError: (e: any) => toast.error(e.message),
  });

  // Smart-Paste: Snapshot für Undo + automatischer Draft-Eintrag im Versionsverlauf
  const [smartPasteUndo, setSmartPasteUndo] = useState<{
    sections: ScriptSection[];
    appliedCount: number;
    at: number;
  } | null>(null);

  const writeSmartPasteDraft = useMutation({
    mutationFn: async (args: { sections: ScriptSection[]; count: number }) => {
      const versionNo = nextVersionNo;
      const { error } = await (supabase.from("call_script_versions" as any).insert({
        organization_id: orgId,
        script_id: s.id,
        version_no: versionNo,
        name: s.name,
        description: s.description,
        sections: args.sections,
        change_note: `Smart-Einfügen: ${args.count} Sektion(en) übernommen`,
        status: "draft",
        created_by: currentUserId,
      }) as any);
      if (error) throw error;
      await supabase.from("call_scripts" as any).update({ current_version_no: versionNo }).eq("id", s.id);
      return versionNo;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["script-versions", s.id] });
      qc.invalidateQueries({ queryKey: ["my-scripts"] });
    },
    onError: (e: any) => toast.error(`Draft konnte nicht gespeichert werden: ${e.message}`),
  });

  const handleSmartPasteApply = (newSections: ScriptSection[], opts: { insertIndex: number | null }) => {
    if (isReadOnly || newSections.length === 0) return;
    const before = s.sections;
    const idx = opts.insertIndex;
    const merged =
      idx == null
        ? [...before, ...newSections]
        : [...before.slice(0, idx), ...newSections, ...before.slice(idx)];
    setS((prev) => ({ ...prev, sections: merged }));
    setSmartPasteUndo({ sections: before, appliedCount: newSections.length, at: Date.now() });
    // Automatisch als Draft im Versionsverlauf protokollieren
    writeSmartPasteDraft.mutate({ sections: merged, count: newSections.length });
  };

  const undoSmartPaste = () => {
    if (!smartPasteUndo) return;
    setS((prev) => ({ ...prev, sections: smartPasteUndo.sections }));
    setSmartPasteUndo(null);
    toast.success("Smart-Einfügen rückgängig gemacht");
  };

  return (
    <div className="space-y-4">
      <SmartScriptPaste
        mergeFields={mergeFields}
        disabled={isReadOnly}
        existingSections={s.sections.map((sec) => ({ id: sec.id, title: sec.title }))}
        onApply={handleSmartPasteApply}
      />
      {smartPasteUndo && (
        <Card className="p-3 flex items-center justify-between gap-2 flex-wrap bg-amber-50 dark:bg-amber-950/30 border-amber-300/60">
          <div className="text-xs flex items-center gap-2">
            <Sparkles className="h-3.5 w-3.5 text-amber-700 dark:text-amber-300" />
            <span>
              {smartPasteUndo.appliedCount} Sektion(en) per Smart-Einfügen übernommen — automatisch als Draft v{nextVersionNo - 1} gespeichert.
            </span>
          </div>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={undoSmartPaste}>
              <Undo2 className="h-3.5 w-3.5 mr-1" />Rückgängig
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setSmartPasteUndo(null)}>
              Verwerfen
            </Button>
          </div>
        </Card>
      )}
      <Card className="overflow-hidden">
        {/* Sticky Header mit Save-Actions */}
        <div className="sticky top-0 z-20 bg-card/95 backdrop-blur border-b px-4 sm:px-5 py-3 flex items-start justify-between gap-3 flex-wrap">
          <div className="flex-1 min-w-[220px] space-y-2">
            <div className="flex items-center gap-2">
              <Input
                disabled={isReadOnly}
                value={s.name}
                onChange={(e) => update("name", e.target.value)}
                className="font-serif text-lg h-9 flex-1"
              />
              <Select disabled={isReadOnly} value={s.script_type} onValueChange={(v) => update("script_type", v as any)}>
                <SelectTrigger className="h-9 w-32 shrink-0"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="setting">Setting</SelectItem>
                  <SelectItem value="closing">Closing</SelectItem>
                  <SelectItem value="discovery">Discovery</SelectItem>
                  <SelectItem value="custom">Custom</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-center gap-3 flex-wrap text-xs text-muted-foreground">
              <label className="flex items-center gap-1.5">
                <Switch disabled={isReadOnly} checked={s.is_default} onCheckedChange={(v) => update("is_default", v)} /> Standard-Skript
              </label>
              <span className="text-[10px]">·</span>
              <span>{s.sections.length} Sektion{s.sections.length === 1 ? "" : "en"}</span>
              {initial.published_version_no != null && (
                <Badge variant="outline" className="text-[10px]">Live: v{initial.published_version_no}</Badge>
              )}
              {isReadOnly && <Badge variant="outline" className="text-[10px]">Nur lesen</Badge>}
              {isDirty && !isReadOnly && (
                <Badge className="text-[10px] bg-amber-500 hover:bg-amber-500">Ungespeicherte Änderungen</Badge>
              )}
              {blockingCount > 0 && (
                <Badge variant="destructive" className="text-[10px]">{blockingCount} Fehler</Badge>
              )}
            </div>
          </div>
          <div className="flex gap-2 items-center">
            <Button size="sm" variant="outline" disabled={isReadOnly || !isDirty} onClick={() => setSaveDialog("draft")}>
              <FileEdit className="h-3.5 w-3.5 mr-1" />Entwurf
            </Button>
            <Button size="sm" disabled={isReadOnly || blockingCount > 0 || !isDirty} onClick={() => setSaveDialog("published")}>
              <CheckCircle2 className="h-3.5 w-3.5 mr-1" />Veröffentlichen v{nextVersionNo}
            </Button>
          </div>
        </div>

        <div className="p-4 sm:p-5 space-y-4">
          <Textarea
            disabled={isReadOnly}
            rows={2}
            placeholder="Kurze Beschreibung (optional)"
            value={s.description ?? ""}
            onChange={(e) => update("description", e.target.value)}
          />

          {/* Sektions-Toolbar */}
          <div className="flex items-center justify-between gap-2 flex-wrap border-b pb-2">
            <div className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Sektionen</div>
            <div className="flex items-center gap-1">
              {s.sections.length > 0 && (
                <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setAllOpen(!allOpen)}>
                  {allOpen ? "Alle einklappen" : "Alle ausklappen"}
                </Button>
              )}
              {!isReadOnly && (
                <Button size="sm" variant="outline" className="h-7" onClick={addSection}>
                  <Plus className="h-3.5 w-3.5 mr-1" />Sektion
                </Button>
              )}
            </div>
          </div>

          <div className="space-y-2">
            {s.sections.map((sec, idx) => {
              const isOpen = !!openSections[sec.id];
              const issues = sectionIssues[idx] ?? [];
              const hasError = issues.some((i) => i.kind === "invalid_syntax" || i.kind === "empty");
              const hasWarn = issues.some((i) => i.kind === "unknown");
              const isDragTarget = dragSectionId !== null && dragSectionId !== sec.id;
              return (
                <div
                  key={sec.id}
                  className={`border rounded-md bg-card transition-colors ${dragSectionId === sec.id ? "opacity-40" : ""} ${hasError ? "border-rose-300" : ""}`}
                  onDragOver={(e) => { if (isDragTarget) e.preventDefault(); }}
                  onDrop={(e) => {
                    if (!isDragTarget) return;
                    e.preventDefault();
                    const fromIdx = s.sections.findIndex((x) => x.id === dragSectionId);
                    if (fromIdx >= 0) reorderSection(fromIdx, idx);
                    setDragSectionId(null);
                  }}
                >
                  {/* Section-Header (immer sichtbar) */}
                  <div className="flex items-center gap-1 p-2">
                    <button
                      type="button"
                      draggable={!isReadOnly}
                      onDragStart={() => setDragSectionId(sec.id)}
                      onDragEnd={() => setDragSectionId(null)}
                      className={`h-8 w-6 flex items-center justify-center text-muted-foreground ${isReadOnly ? "cursor-not-allowed opacity-30" : "cursor-grab active:cursor-grabbing hover:text-foreground"}`}
                      title="Ziehen zum Umsortieren"
                      aria-label="Sektion verschieben"
                    >
                      <GripVertical className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleSection(sec.id)}
                      className="h-8 w-6 flex items-center justify-center text-muted-foreground hover:text-foreground shrink-0"
                      aria-label={isOpen ? "Einklappen" : "Ausklappen"}
                    >
                      <ChevronRight className={`h-4 w-4 transition-transform ${isOpen ? "rotate-90" : ""}`} />
                    </button>
                    <span className="text-xs text-muted-foreground w-6 shrink-0 tabular-nums">{idx + 1}.</span>
                    <Input
                      disabled={isReadOnly}
                      value={sec.title}
                      onChange={(e) => updateSection(idx, { title: e.target.value })}
                      className="h-8 font-medium border-0 shadow-none focus-visible:ring-1 px-2"
                      placeholder="Sektions-Titel"
                    />
                    {!isOpen && sec.goal && (
                      <span className="hidden md:inline text-xs text-muted-foreground truncate max-w-[260px]" title={sec.goal}>
                        — {sec.goal}
                      </span>
                    )}
                    {hasError && <AlertCircle className="h-4 w-4 text-rose-500 shrink-0" aria-label="Fehler" />}
                    {!hasError && hasWarn && <Info className="h-4 w-4 text-amber-500 shrink-0" aria-label="Warnung" />}
                    <Button size="icon" variant="ghost" className="h-7 w-7 shrink-0" disabled={isReadOnly || idx === 0} onClick={() => moveSection(idx, -1)} title="Nach oben">
                      <ChevronUp className="h-3.5 w-3.5" />
                    </Button>
                    <Button size="icon" variant="ghost" className="h-7 w-7 shrink-0" disabled={isReadOnly || idx === s.sections.length - 1} onClick={() => moveSection(idx, 1)} title="Nach unten">
                      <ChevronDown className="h-3.5 w-3.5" />
                    </Button>
                    <Button size="icon" variant="ghost" className="h-7 w-7 shrink-0 text-rose-600" disabled={isReadOnly} onClick={() => removeSection(idx)} title="Löschen">
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>

                  {/* Section-Body (nur wenn offen) */}
                  {isOpen && (
                    <div className="px-3 pb-3 space-y-2 border-t bg-muted/20">
                      <div className="grid sm:grid-cols-2 gap-2 pt-3">
                        <div>
                          <Label className="text-[10px] uppercase text-muted-foreground">Ziel der Sektion</Label>
                          <Input disabled={isReadOnly} value={sec.goal ?? ""} onChange={(e) => updateSection(idx, { goal: e.target.value })} className="h-8" />
                        </div>
                        <div>
                          <Label className="text-[10px] uppercase text-muted-foreground">Trigger-Wörter</Label>
                          <Input
                            disabled={isReadOnly}
                            value={(sec.trigger_keywords ?? []).join(", ")}
                            onChange={(e) => updateSection(idx, { trigger_keywords: e.target.value.split(",").map((t) => t.trim()).filter(Boolean) })}
                            className="h-8"
                            placeholder="z. B. termin, später, kosten"
                          />
                        </div>
                      </div>
                      <Textarea
                        disabled={isReadOnly}
                        value={sec.body}
                        onChange={(e) => updateSection(idx, { body: e.target.value })}
                        rows={6}
                        className={`font-serif ${hasError ? "border-rose-400 focus-visible:ring-rose-400" : ""}`}
                        placeholder="Skript-Text mit {{merge_tags}} …"
                      />

                      {issues.length > 0 && (
                        <ul className="space-y-1 text-[11px]">
                          {issues.map((iss, i) => {
                            const isHard = iss.kind === "invalid_syntax" || iss.kind === "empty";
                            const Icon = isHard ? AlertCircle : Info;
                            const cls = isHard
                              ? "bg-rose-50 dark:bg-rose-950/30 text-rose-800 dark:text-rose-200 border-rose-300/60"
                              : "bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200 border-amber-300/60";
                            return (
                              <li key={i} className={`flex items-start gap-1.5 border rounded px-2 py-1 ${cls}`}>
                                <Icon className="h-3 w-3 mt-0.5 shrink-0" />
                                <span className="flex-1">{iss.message}</span>
                              </li>
                            );
                          })}
                        </ul>
                      )}

                      {!isReadOnly && (
                        <details className="text-[11px]">
                          <summary className="cursor-pointer text-muted-foreground select-none">
                            Verfügbare Felder einfügen ({mergeFields.length})
                          </summary>
                          <div className="flex flex-wrap gap-1 mt-2">
                            {mergeFields.map((f) => (
                              <button
                                key={f.key}
                                type="button"
                                onClick={() => updateSection(idx, { body: sec.body + ` {{${f.key}}}` })}
                                className="text-[10px] px-1.5 py-0.5 rounded border hover:bg-muted"
                                title={f.label}
                              >
                                {`{{${f.key}}}`}
                              </button>
                            ))}
                          </div>
                        </details>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
            {s.sections.length === 0 && (
              <div className="text-center py-8 text-sm text-muted-foreground border border-dashed rounded-md">
                Noch keine Sektionen — füge die erste hinzu.
              </div>
            )}
          </div>

          {/* Footer mit Löschen-Aktion (selten gebraucht, deshalb unten) */}
          <div className="flex items-center justify-end pt-2 border-t">
            <Button size="sm" variant="ghost" className="text-rose-600" disabled={isReadOnly} onClick={onDelete}>
              <Trash2 className="h-3.5 w-3.5 mr-1" />Skript löschen
            </Button>
          </div>
        </div>
      </Card>


      <ScriptAssignmentsSection
        scriptId={s.id}
        organizationId={orgId}
        currentUserId={currentUserId}
        canEdit={!isReadOnly}
      />

      <Card className="p-4">
        <div className="flex items-center gap-2 mb-3">
          <History className="h-4 w-4" />
          <h2 className="font-medium text-sm">Versionsverlauf</h2>
          <span className="text-xs text-muted-foreground">({versions?.length ?? 0})</span>
        </div>
        <ul className="space-y-1.5">
          {(versions ?? []).map((v) => {
            const isLive = v.version_no === initial.published_version_no && v.status === "published";
            const statusColor =
              v.status === "published" ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
              : v.status === "draft" ? "bg-amber-100 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200"
              : v.status === "pending_review" ? "bg-blue-100 text-blue-800 dark:bg-blue-950/40 dark:text-blue-300"
              : "bg-muted text-muted-foreground";
            return (
              <li key={v.id} className="border rounded-md p-2.5 flex items-start gap-2 flex-wrap">
                <Badge variant="outline" className="text-[10px]">v{v.version_no}</Badge>
                <span className={`text-[10px] px-1.5 py-0.5 rounded ${statusColor}`}>{v.status}</span>
                {isLive && <Badge className="text-[9px] bg-emerald-600">Live</Badge>}
                <div className="flex-1 min-w-[180px] text-xs">
                  <div className="font-medium">{v.change_note || <span className="text-muted-foreground italic">— keine Notiz —</span>}</div>
                  <div className="text-muted-foreground text-[10px]">
                    {new Date(v.created_at).toLocaleString("de-DE")}
                    {v.published_at && v.status === "published" && ` · veröffentlicht ${new Date(v.published_at).toLocaleDateString("de-DE")}`}
                  </div>
                </div>
                <div className="flex gap-1">
                  <Button size="sm" variant="ghost" className="h-7 text-[11px]" onClick={() => loadIntoEditor(v)}>
                    Laden
                  </Button>
                  {v.status === "draft" && !isReadOnly && (
                    <Button size="sm" variant="outline" className="h-7 text-[11px]" onClick={() => publishDraft.mutate(v)}>
                      <CheckCircle2 className="h-3 w-3 mr-1" />Freigeben
                    </Button>
                  )}
                  {!isLive && v.status === "published" && !isReadOnly && (
                    <Button size="sm" variant="outline" className="h-7 text-[11px]"
                      onClick={() => { if (confirm(`Auf v${v.version_no} zurückrollen? Es entsteht eine neue veröffentlichte Version.`)) rollback.mutate(v); }}>
                      <RotateCcw className="h-3 w-3 mr-1" />Rollback
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
          {!versions?.length && <li className="text-xs text-muted-foreground">Noch keine Versionen.</li>}
        </ul>
      </Card>

      <Dialog open={!!saveDialog} onOpenChange={(o) => { if (!o) { setSaveDialog(null); setChangeNote(""); } }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {saveDialog === "published" ? `Als v${nextVersionNo} veröffentlichen` : `Entwurf v${nextVersionNo} speichern`}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-2">
            <Label className="text-xs">Änderungsnotiz (optional)</Label>
            <Textarea rows={3} value={changeNote} onChange={(e) => setChangeNote(e.target.value)}
              placeholder="z. B. Eröffnung gekürzt, neue Bedarfs-Frage ergänzt" />
            {saveDialog === "published" && unknownKeys.length > 0 && (
              <div className="text-[11px] text-amber-700 dark:text-amber-300 flex items-start gap-1.5">
                <Info className="h-3 w-3 mt-0.5" />
                <span>{unknownKeys.length} unbekannte Platzhalter werden im Call als Lücke (▢) angezeigt.</span>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => { setSaveDialog(null); setChangeNote(""); }}>Abbrechen</Button>
            <Button onClick={() => saveDialog && saveMutation.mutate(saveDialog)} disabled={saveMutation.isPending}>
              {saveDialog === "published" ? "Veröffentlichen" : "Entwurf speichern"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
