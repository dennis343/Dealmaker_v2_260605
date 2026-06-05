// Phase 5.5+ — Geteilte Editoren für Pipeline-Stages und Lead-Felder.
// Wird im Onboarding-Wizard und in der Admin-Instanz-Seite verwendet.
// 5.6: StagesEditor unterstützt Inline-Rename, FieldsEditor unterstützt
// Inline-Edit (Label/Type/Options) und Select-Options.
import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { X, ArrowUp, ArrowDown, Pencil, Check } from "lucide-react";
import { toast } from "sonner";
import type { IndustryConfig } from "@/lib/instanceConfig";

export type Field = IndustryConfig["leadFieldSchema"][number];

const KEY_RE = /^[a-z][a-z0-9_]{0,39}$/;
const FIELD_TYPES = ["text", "number", "boolean", "select", "date"] as const;

export function StagesEditor({
  stages, onChange, label = "Pipeline-Stufen (Reihenfolge wichtig)",
}: { stages: string[]; onChange: (v: string[]) => void; label?: string }) {
  const [draft, setDraft] = useState("");
  const [editIdx, setEditIdx] = useState<number | null>(null);
  const [editVal, setEditVal] = useState("");

  const validateName = (v: string, ignoreIdx?: number) => {
    const t = v.trim();
    if (!t) return "Name darf nicht leer sein";
    if (t.length > 40) return "Max. 40 Zeichen";
    const dup = stages.some((s, i) => i !== ignoreIdx && s.toLowerCase() === t.toLowerCase());
    if (dup) return "Stufe existiert bereits";
    return null;
  };

  const add = () => {
    const err = validateName(draft);
    if (err) { toast.error(err); return; }
    if (stages.length >= 12) { toast.error("Max. 12 Stufen"); return; }
    onChange([...stages, draft.trim()]);
    setDraft("");
  };

  const move = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= stages.length) return;
    const next = [...stages];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  };

  const startEdit = (i: number) => { setEditIdx(i); setEditVal(stages[i]); };
  const saveEdit = () => {
    if (editIdx === null) return;
    const err = validateName(editVal, editIdx);
    if (err) { toast.error(err); return; }
    const next = [...stages];
    next[editIdx] = editVal.trim();
    onChange(next);
    setEditIdx(null); setEditVal("");
  };

  return (
    <div className="space-y-3">
      <Label>{label}</Label>
      <div className="flex flex-wrap gap-2">
        {stages.map((s, i) => (
          <div key={`${s}-${i}`} className="inline-flex items-center">
            {editIdx === i ? (
              <span className="inline-flex items-center gap-1 rounded-md border bg-background px-2 py-1 text-sm">
                <span className="text-muted-foreground">{i + 1}.</span>
                <Input value={editVal} onChange={(e) => setEditVal(e.target.value)}
                  className="h-7 w-32 px-2 py-0 text-sm"
                  onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); saveEdit(); } if (e.key === "Escape") setEditIdx(null); }}
                  autoFocus
                />
                <button onClick={saveEdit} className="hover:text-primary" aria-label="Speichern"><Check className="h-3 w-3" /></button>
                <button onClick={() => setEditIdx(null)} className="hover:text-destructive" aria-label="Abbrechen"><X className="h-3 w-3" /></button>
              </span>
            ) : (
              <Badge variant="secondary" className="text-sm gap-1">
                <span className="text-muted-foreground">{i + 1}.</span> {s}
                <button onClick={() => move(i, -1)} disabled={i === 0} className="ml-1 disabled:opacity-30 hover:text-primary" aria-label="Nach oben"><ArrowUp className="h-3 w-3" /></button>
                <button onClick={() => move(i, 1)} disabled={i === stages.length - 1} className="disabled:opacity-30 hover:text-primary" aria-label="Nach unten"><ArrowDown className="h-3 w-3" /></button>
                <button onClick={() => startEdit(i)} className="hover:text-primary" aria-label="Umbenennen"><Pencil className="h-3 w-3" /></button>
                <button onClick={() => onChange(stages.filter((_, idx) => idx !== i))} className="hover:text-destructive" aria-label="Entfernen"><X className="h-3 w-3" /></button>
              </Badge>
            )}
          </div>
        ))}
      </div>
      <div className="flex gap-2">
        <Input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Neue Stufe …"
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }}
        />
        <Button variant="outline" onClick={add}>Hinzufügen</Button>
      </div>
    </div>
  );
}

export function FieldsEditor({
  fields, onChange, label = "Lead-Felder",
}: { fields: Field[]; onChange: (v: Field[]) => void; label?: string }) {
  const [key, setKey] = useState("");
  const [labelInput, setLabelInput] = useState("");
  const [type, setType] = useState<string>("text");
  const [optionsInput, setOptionsInput] = useState("");
  const [editIdx, setEditIdx] = useState<number | null>(null);
  const [editLabel, setEditLabel] = useState("");
  const [editType, setEditType] = useState("text");
  const [editOptions, setEditOptions] = useState("");

  const parseOptions = (s: string) =>
    s.split(",").map((o) => o.trim()).filter(Boolean);

  const add = () => {
    const k = key.trim();
    const l = labelInput.trim();
    if (!k || !l) { toast.error("Key und Label sind erforderlich"); return; }
    if (!KEY_RE.test(k)) { toast.error("Key: a-z, 0-9, _; mit Buchstabe beginnen"); return; }
    if (fields.some((f) => f.key === k)) { toast.error("Key existiert bereits"); return; }
    if (fields.length >= 30) { toast.error("Max. 30 Felder"); return; }
    const opts = type === "select" ? parseOptions(optionsInput) : undefined;
    if (type === "select" && (!opts || opts.length === 0)) { toast.error("Select-Felder brauchen mind. 1 Option"); return; }
    const next: Field = { key: k, label: l, type, ...(opts ? { options: opts } : {}) };
    onChange([...fields, next]);
    setKey(""); setLabelInput(""); setOptionsInput(""); setType("text");
  };

  const startEdit = (i: number) => {
    const f = fields[i];
    setEditIdx(i);
    setEditLabel(f.label);
    setEditType(f.type);
    setEditOptions(f.options?.join(", ") ?? "");
  };
  const saveEdit = () => {
    if (editIdx === null) return;
    const l = editLabel.trim();
    if (!l) { toast.error("Label darf nicht leer sein"); return; }
    const opts = editType === "select" ? parseOptions(editOptions) : undefined;
    if (editType === "select" && (!opts || opts.length === 0)) { toast.error("Select-Felder brauchen mind. 1 Option"); return; }
    const next = [...fields];
    const cur = next[editIdx];
    next[editIdx] = { key: cur.key, label: l, type: editType, ...(opts ? { options: opts } : {}) };
    onChange(next);
    setEditIdx(null);
  };

  return (
    <div className="space-y-3">
      <Label>{label}</Label>
      <div className="space-y-2">
        {fields.map((f, i) => (
          <div key={f.key} className="rounded border p-2 text-sm">
            {editIdx === i ? (
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <code className="text-xs text-muted-foreground">{f.key}</code>
                  <Input value={editLabel} onChange={(e) => setEditLabel(e.target.value)} className="h-8 text-sm" placeholder="Label" />
                  <select value={editType} onChange={(e) => setEditType(e.target.value)} className="rounded border bg-background px-2 text-sm h-8">
                    {FIELD_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
                {editType === "select" && (
                  <Input value={editOptions} onChange={(e) => setEditOptions(e.target.value)} className="h-8 text-sm" placeholder="Optionen, kommagetrennt" />
                )}
                <div className="flex gap-2 justify-end">
                  <Button size="sm" variant="ghost" onClick={() => setEditIdx(null)}>Abbrechen</Button>
                  <Button size="sm" onClick={saveEdit}><Check className="h-3 w-3 mr-1" /> Speichern</Button>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-2 flex-wrap">
                <code className="text-xs text-muted-foreground">{f.key}</code>
                <span className="font-medium">{f.label}</span>
                <Badge variant="outline" className="text-xs">{f.type}</Badge>
                {f.options && f.options.length > 0 && (
                  <span className="text-xs text-muted-foreground truncate">[{f.options.join(", ")}]</span>
                )}
                <button onClick={() => startEdit(i)} className="ml-auto text-muted-foreground hover:text-primary" aria-label="Bearbeiten">
                  <Pencil className="h-3 w-3" />
                </button>
                <button
                  onClick={() => onChange(fields.filter((_, idx) => idx !== i))}
                  className="text-muted-foreground hover:text-destructive"
                  aria-label="Feld entfernen"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            )}
          </div>
        ))}
        {fields.length === 0 && <p className="text-xs text-muted-foreground">Noch keine Felder definiert.</p>}
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <Input value={key} onChange={(e) => setKey(e.target.value)} placeholder="key (z. B. company)" />
        <Input value={labelInput} onChange={(e) => setLabelInput(e.target.value)} placeholder="Label (z. B. Firma)" />
        <select value={type} onChange={(e) => setType(e.target.value)} className="rounded border bg-background px-2 text-sm h-9">
          {FIELD_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
      </div>
      {type === "select" && (
        <Input value={optionsInput} onChange={(e) => setOptionsInput(e.target.value)} placeholder="Optionen, kommagetrennt (z. B. Klein, Mittel, Groß)" />
      )}
      <Button variant="outline" size="sm" onClick={add}>Feld hinzufügen</Button>
    </div>
  );
}
