import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { BookOpen, Plus, Pencil, Trash2, Loader2, X } from "lucide-react";
import { toast } from "sonner";

type Playbook = {
  id: string;
  organization_id: string;
  name: string;
  description: string | null;
  status: "draft" | "active" | "archived";
  created_at: string;
};

type Entry = {
  id: string;
  playbook_id: string;
  organization_id: string;
  objection_type: string;
  trigger_phrases: string[];
  responses: string[];
  status: "active" | "archived";
  usage_count: number;
  helpful_count: number;
  unhelpful_count: number;
};

const OBJECTION_TYPES = ["preis", "timing", "bedarf", "vertrauen", "wettbewerb", "intern", "sonstiges"] as const;

export function PlaybooksTab() {
  const { membership, hasPermission } = useAuth();
  const orgId = membership?.organization_id;
  const canManage = hasPermission("manage_playbooks");

  const [loading, setLoading] = useState(true);
  const [playbooks, setPlaybooks] = useState<Playbook[]>([]);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [selectedPb, setSelectedPb] = useState<string | null>(null);
  const [pbDialogOpen, setPbDialogOpen] = useState(false);
  const [editingPb, setEditingPb] = useState<Playbook | null>(null);
  const [entryDialogOpen, setEntryDialogOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<Entry | null>(null);

  const load = async () => {
    if (!orgId) return;
    setLoading(true);
    const [pbRes, enRes] = await Promise.all([
      supabase.from("playbooks").select("*").eq("organization_id", orgId).order("created_at", { ascending: false }),
      supabase.from("playbook_entries").select("*").eq("organization_id", orgId).order("created_at", { ascending: false }),
    ]);
    if (pbRes.error) toast.error(pbRes.error.message);
    if (enRes.error) toast.error(enRes.error.message);
    const pbs = (pbRes.data ?? []) as Playbook[];
    setPlaybooks(pbs);
    setEntries(((enRes.data ?? []) as any[]).map((e) => ({
      ...e,
      responses: Array.isArray(e.responses) ? e.responses : [],
      trigger_phrases: e.trigger_phrases ?? [],
    })));
    if (!selectedPb && pbs.length) setSelectedPb(pbs[0].id);
    setLoading(false);
  };

  useEffect(() => { load(); /* eslint-disable-next-line */ }, [orgId]);

  const currentEntries = useMemo(
    () => entries.filter((e) => e.playbook_id === selectedPb),
    [entries, selectedPb],
  );

  if (loading) {
    return (
      <Card className="p-6 flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Lade Playbooks …
      </Card>
    );
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-[280px_1fr] gap-4">
      {/* Left: playbook list */}
      <Card className="p-3 space-y-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-medium">
            <BookOpen className="h-4 w-4 text-primary" /> Playbooks
          </div>
          {canManage && (
            <Button size="sm" variant="ghost" onClick={() => { setEditingPb(null); setPbDialogOpen(true); }}>
              <Plus className="h-4 w-4" />
            </Button>
          )}
        </div>
        {playbooks.length === 0 ? (
          <p className="text-xs text-muted-foreground p-2">Noch keine Playbooks angelegt.</p>
        ) : (
          <div className="space-y-1">
            {playbooks.map((p) => (
              <button
                key={p.id}
                onClick={() => setSelectedPb(p.id)}
                className={`w-full text-left px-2 py-1.5 rounded text-sm hover:bg-muted ${selectedPb === p.id ? "bg-muted" : ""}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate">{p.name}</span>
                  <Badge variant={p.status === "active" ? "default" : "outline"} className="text-[9px]">
                    {p.status}
                  </Badge>
                </div>
                {p.description && <div className="text-[10px] text-muted-foreground truncate">{p.description}</div>}
              </button>
            ))}
          </div>
        )}
      </Card>

      {/* Right: entries */}
      <Card className="p-4 space-y-3">
        {selectedPb ? (
          <>
            {(() => {
              const pb = playbooks.find((p) => p.id === selectedPb);
              if (!pb) return null;
              return (
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-medium">{pb.name}</div>
                    {pb.description && <div className="text-xs text-muted-foreground">{pb.description}</div>}
                  </div>
                  <div className="flex gap-1">
                    {canManage && (
                      <>
                        <Button size="sm" variant="ghost" onClick={() => { setEditingPb(pb); setPbDialogOpen(true); }}>
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={async () => {
                            if (!confirm("Playbook wirklich löschen?")) return;
                            const { error } = await supabase.from("playbooks").delete().eq("id", pb.id);
                            if (error) toast.error(error.message);
                            else { toast.success("Gelöscht"); setSelectedPb(null); load(); }
                          }}
                        >
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              );
            })()}
            <div className="flex items-center justify-between">
              <div className="text-sm font-medium">Einwand-Karten ({currentEntries.length})</div>
              {canManage && (
                <Button size="sm" onClick={() => { setEditingEntry(null); setEntryDialogOpen(true); }}>
                  <Plus className="h-4 w-4 mr-1" /> Karte
                </Button>
              )}
            </div>
            {currentEntries.length === 0 ? (
              <p className="text-xs text-muted-foreground">Noch keine Einwand-Karten in diesem Playbook.</p>
            ) : (
              <div className="space-y-2">
                {currentEntries.map((e) => (
                  <div key={e.id} className="border rounded p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <Badge style={{ backgroundColor: "#DC2626", color: "white" }} className="text-[10px] uppercase">
                        {e.objection_type}
                      </Badge>
                      <div className="flex items-center gap-2 text-[10px] text-muted-foreground">
                        <span>used {e.usage_count}</span>
                        <span className="text-emerald-600">+{e.helpful_count}</span>
                        <span className="text-destructive">-{e.unhelpful_count}</span>
                        {canManage && (
                          <>
                            <Button size="sm" variant="ghost" className="h-6 w-6 p-0" onClick={() => { setEditingEntry(e); setEntryDialogOpen(true); }}>
                              <Pencil className="h-3 w-3" />
                            </Button>
                            <Button
                              size="sm" variant="ghost" className="h-6 w-6 p-0"
                              onClick={async () => {
                                if (!confirm("Karte löschen?")) return;
                                const { error } = await supabase.from("playbook_entries").delete().eq("id", e.id);
                                if (error) toast.error(error.message); else { toast.success("Gelöscht"); load(); }
                              }}
                            >
                              <Trash2 className="h-3 w-3 text-destructive" />
                            </Button>
                          </>
                        )}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {e.trigger_phrases.map((t, i) => (
                        <Badge key={i} variant="outline" className="text-[10px]">„{t}"</Badge>
                      ))}
                    </div>
                    <ol className="list-decimal pl-5 text-sm space-y-0.5">
                      {e.responses.map((r, i) => <li key={i}>{r}</li>)}
                    </ol>
                  </div>
                ))}
              </div>
            )}
          </>
        ) : (
          <p className="text-sm text-muted-foreground">Bitte ein Playbook auswählen oder neu anlegen.</p>
        )}
      </Card>

      {/* Playbook dialog */}
      <PlaybookEditDialog
        open={pbDialogOpen}
        onOpenChange={setPbDialogOpen}
        orgId={orgId ?? null}
        editing={editingPb}
        onSaved={(id) => { load(); if (id) setSelectedPb(id); }}
      />

      {/* Entry dialog */}
      <EntryEditDialog
        open={entryDialogOpen}
        onOpenChange={setEntryDialogOpen}
        orgId={orgId ?? null}
        playbookId={selectedPb}
        editing={editingEntry}
        onSaved={() => load()}
      />
    </div>
  );
}

function PlaybookEditDialog({
  open, onOpenChange, orgId, editing, onSaved,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  orgId: string | null;
  editing: Playbook | null;
  onSaved: (id: string | null) => void;
}) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [status, setStatus] = useState<"draft" | "active" | "archived">("draft");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setName(editing?.name ?? "");
      setDescription(editing?.description ?? "");
      setStatus(editing?.status ?? "draft");
    }
  }, [open, editing]);

  const save = async () => {
    if (!orgId) return;
    if (!name.trim()) { toast.error("Name fehlt"); return; }
    setSaving(true);
    let id: string | null = null;
    if (editing) {
      const { error } = await supabase.from("playbooks")
        .update({ name: name.trim(), description: description.trim() || null, status })
        .eq("id", editing.id);
      if (error) toast.error(error.message);
      else { id = editing.id; toast.success("Aktualisiert"); }
    } else {
      const { data, error } = await supabase.from("playbooks")
        .insert({ organization_id: orgId, name: name.trim(), description: description.trim() || null, status })
        .select("id").single();
      if (error) toast.error(error.message);
      else { id = data.id; toast.success("Angelegt"); }
    }
    setSaving(false);
    if (id) { onOpenChange(false); onSaved(id); }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader><DialogTitle>{editing ? "Playbook bearbeiten" : "Neues Playbook"}</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div><Label>Name</Label><Input value={name} onChange={(e) => setName(e.target.value)} /></div>
          <div><Label>Beschreibung</Label><Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} /></div>
          <div>
            <Label>Status</Label>
            <Select value={status} onValueChange={(v) => setStatus(v as any)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="draft">Entwurf</SelectItem>
                <SelectItem value="active">Aktiv</SelectItem>
                <SelectItem value="archived">Archiviert</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Abbrechen</Button>
          <Button onClick={save} disabled={saving}>{saving && <Loader2 className="h-4 w-4 animate-spin mr-1" />}Speichern</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function EntryEditDialog({
  open, onOpenChange, orgId, playbookId, editing, onSaved,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  orgId: string | null;
  playbookId: string | null;
  editing: Entry | null;
  onSaved: () => void;
}) {
  const [type, setType] = useState<string>("preis");
  const [triggers, setTriggers] = useState<string[]>([]);
  const [triggerInput, setTriggerInput] = useState("");
  const [responses, setResponses] = useState<string[]>([""]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setType(editing?.objection_type ?? "preis");
      setTriggers(editing?.trigger_phrases ?? []);
      setTriggerInput("");
      setResponses(editing && editing.responses.length ? editing.responses : [""]);
    }
  }, [open, editing]);

  const addTrigger = () => {
    const t = triggerInput.trim();
    if (!t) return;
    setTriggers((p) => [...p, t]);
    setTriggerInput("");
  };

  const save = async () => {
    if (!orgId || !playbookId) return;
    const cleanResp = responses.map((r) => r.trim()).filter(Boolean).slice(0, 3);
    if (!cleanResp.length) { toast.error("Mindestens eine Antwort angeben"); return; }
    if (triggers.length === 0) { toast.error("Mindestens eine Trigger-Phrase"); return; }
    setSaving(true);
    const payload = {
      organization_id: orgId,
      playbook_id: playbookId,
      objection_type: type,
      trigger_phrases: triggers,
      responses: cleanResp,
      status: "active" as const,
    };
    if (editing) {
      const { error } = await supabase.from("playbook_entries").update(payload).eq("id", editing.id);
      if (error) toast.error(error.message); else toast.success("Aktualisiert");
    } else {
      const { error } = await supabase.from("playbook_entries").insert(payload);
      if (error) toast.error(error.message); else toast.success("Angelegt");
    }
    setSaving(false);
    onOpenChange(false);
    onSaved();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader><DialogTitle>{editing ? "Karte bearbeiten" : "Neue Einwand-Karte"}</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div>
            <Label>Einwand-Typ</Label>
            <Select value={type} onValueChange={setType}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {OBJECTION_TYPES.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Trigger-Phrasen</Label>
            <div className="flex gap-2">
              <Input
                value={triggerInput}
                onChange={(e) => setTriggerInput(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addTrigger(); } }}
                placeholder='z. B. "zu teuer"'
              />
              <Button type="button" variant="outline" onClick={addTrigger}>Hinzufügen</Button>
            </div>
            <div className="flex flex-wrap gap-1 mt-2">
              {triggers.map((t, i) => (
                <Badge key={i} variant="outline" className="text-[10px] gap-1">
                  „{t}"
                  <button onClick={() => setTriggers((p) => p.filter((_, j) => j !== i))}>
                    <X className="h-3 w-3" />
                  </button>
                </Badge>
              ))}
            </div>
          </div>
          <div>
            <Label>Antworten (1–3)</Label>
            {responses.map((r, i) => (
              <div key={i} className="flex gap-2 mt-1">
                <Textarea
                  value={r} rows={2}
                  onChange={(e) => setResponses((p) => p.map((x, j) => j === i ? e.target.value : x))}
                />
                {responses.length > 1 && (
                  <Button variant="ghost" size="sm" onClick={() => setResponses((p) => p.filter((_, j) => j !== i))}>
                    <X className="h-4 w-4" />
                  </Button>
                )}
              </div>
            ))}
            {responses.length < 3 && (
              <Button variant="outline" size="sm" className="mt-2" onClick={() => setResponses((p) => [...p, ""])}>
                <Plus className="h-4 w-4 mr-1" /> Antwort hinzufügen
              </Button>
            )}
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Abbrechen</Button>
          <Button onClick={save} disabled={saving}>{saving && <Loader2 className="h-4 w-4 animate-spin mr-1" />}Speichern</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
