// Smart-Einfügen für Skripte: Roher Skripttext rein, KI schlägt Sektionen vor,
// Nutzer kann sortieren (Drag&Drop), Merge-Felder mappen/entfernen, Position
// im Editor wählen und einzeln/alle übernehmen.
import { useMemo, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Popover, PopoverContent, PopoverTrigger,
} from "@/components/ui/popover";
import {
  Sparkles, Loader2, ChevronDown, Check, Wand2, GripVertical, X, AlertCircle,
} from "lucide-react";
import { toast } from "sonner";
import { extractMergeKeys, type ScriptSection } from "@/lib/script-merge";

type Suggestion = {
  id: string;
  title: string;
  goal: string;
  body: string;
  trigger_keywords: string[];
};

export type SmartPasteApplyOpts = { insertIndex: number | null };

export function SmartScriptPaste({
  mergeFields,
  disabled,
  onApply,
  existingSections,
}: {
  mergeFields: { key: string; label: string }[];
  disabled?: boolean;
  onApply: (sections: ScriptSection[], opts: SmartPasteApplyOpts) => void;
  existingSections: { id: string; title: string }[];
}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [suggestions, setSuggestions] = useState<Suggestion[] | null>(null);
  const [rationale, setRationale] = useState<string>("");
  const [dragId, setDragId] = useState<string | null>(null);
  // Insert-Position: -1 = oben, n = nach Sektion n, "end" = ans Ende
  const [insertPos, setInsertPos] = useState<string>("end");

  const knownKeys = useMemo(() => new Set(mergeFields.map((f) => f.key)), [mergeFields]);

  const parse = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.functions.invoke("parse-script-text", {
        body: { text, merge_fields: mergeFields },
      });
      if (error) throw new Error(error.message);
      const r = data as any;
      if (!r?.ok) throw new Error(r?.error ?? "Konnte den Text nicht zerlegen.");
      return r as { sections: Omit<Suggestion, "id">[]; rationale?: string };
    },
    onSuccess: (r) => {
      setSuggestions(r.sections.map((s) => ({ ...s, id: crypto.randomUUID() })));
      setRationale(r.rationale ?? "");
      toast.success(`${r.sections.length} Sektionen vorgeschlagen.`);
    },
    onError: (e: any) => toast.error(e?.message ?? "Parsen fehlgeschlagen"),
  });

  const updateSuggestion = (id: string, patch: Partial<Suggestion>) => {
    setSuggestions((prev) => prev && prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  };
  const removeSuggestion = (id: string) => {
    setSuggestions((prev) => prev && prev.filter((s) => s.id !== id));
  };

  const toSection = (s: Suggestion): ScriptSection => ({
    id: crypto.randomUUID(),
    title: s.title || "Sektion",
    body: s.body,
    goal: s.goal,
    trigger_keywords: s.trigger_keywords ?? [],
  });

  const computeInsertIndex = (): number | null => {
    if (insertPos === "end") return null;
    if (insertPos === "top") return 0;
    const n = parseInt(insertPos, 10);
    return Number.isFinite(n) ? n + 1 : null;
  };

  const applyOne = (id: string) => {
    if (!suggestions) return;
    const sug = suggestions.find((s) => s.id === id);
    if (!sug) return;
    onApply([toSection(sug)], { insertIndex: computeInsertIndex() });
    removeSuggestion(id);
    toast.success("Sektion übernommen");
  };

  const applyAll = () => {
    if (!suggestions?.length) return;
    onApply(suggestions.map(toSection), { insertIndex: computeInsertIndex() });
    toast.success(`${suggestions.length} Sektionen übernommen`);
    setSuggestions(null);
    setText("");
    setOpen(false);
  };

  const reset = () => {
    setSuggestions(null);
    setRationale("");
  };

  // Drag & Drop ----------------------------------------------------------
  const onDragStart = (id: string) => setDragId(id);
  const onDragOver = (e: React.DragEvent) => e.preventDefault();
  const onDrop = (overId: string) => {
    if (!dragId || dragId === overId || !suggestions) return;
    const from = suggestions.findIndex((s) => s.id === dragId);
    const to = suggestions.findIndex((s) => s.id === overId);
    if (from < 0 || to < 0) return;
    const next = [...suggestions];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    setSuggestions(next);
    setDragId(null);
  };

  // Merge-Feld-Mapping ---------------------------------------------------
  const replaceKey = (id: string, oldKey: string, newKey: string | null) => {
    setSuggestions((prev) =>
      prev && prev.map((s) => {
        if (s.id !== id) return s;
        const re = new RegExp(`\\{\\{\\s*${oldKey.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\}\\}`, "g");
        const body = newKey
          ? s.body.replace(re, `{{${newKey}}}`)
          : s.body.replace(re, "");
        return { ...s, body };
      }),
    );
  };

  return (
    <Card className="p-4 border-dashed">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="w-full flex items-center gap-2 text-left"
      >
        <Wand2 className="h-4 w-4 text-primary" />
        <div className="flex-1 min-w-0">
          <div className="text-sm font-medium flex items-center gap-2">
            Smart-Einfügen
            <Badge variant="secondary" className="text-[10px]">KI</Badge>
          </div>
          <p className="text-xs text-muted-foreground line-clamp-1">
            Skripttext einfügen — KI schlägt Sektionen mit Merge-Feldern vor, sortieren per Drag&amp;Drop, dann übernehmen.
          </p>
        </div>
        <ChevronDown className={`h-4 w-4 text-muted-foreground transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div className="mt-3 space-y-3">
          <div>
            <Label className="text-[10px] uppercase text-muted-foreground">Skripttext einfügen</Label>
            <Textarea
              disabled={disabled || parse.isPending}
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={6}
              placeholder="Hier den kompletten Skripttext einfügen — egal ob aus Word, PDF, OneNote oder Notiz."
              className="font-serif text-sm"
            />
            <div className="flex items-center justify-between gap-2 mt-2 flex-wrap">
              <p className="text-[11px] text-muted-foreground">
                Tipp: Je mehr Originaltext, desto besser die Sektionen. Mindestens 20 Zeichen.
              </p>
              <div className="flex gap-2">
                {suggestions && (
                  <Button size="sm" variant="ghost" onClick={reset} disabled={parse.isPending}>
                    Verwerfen
                  </Button>
                )}
                <Button
                  size="sm"
                  onClick={() => parse.mutate()}
                  disabled={disabled || parse.isPending || text.trim().length < 20}
                >
                  {parse.isPending ? (
                    <><Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />Analysiere …</>
                  ) : (
                    <><Sparkles className="h-3.5 w-3.5 mr-1" />Vorschläge generieren</>
                  )}
                </Button>
              </div>
            </div>
          </div>

          {suggestions && suggestions.length > 0 && (
            <div className="space-y-2 pt-3 border-t">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="text-xs text-muted-foreground">
                  {suggestions.length} Sektion{suggestions.length === 1 ? "" : "en"} vorgeschlagen
                  {rationale ? ` · ${rationale}` : ""}
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <Label className="text-[10px] uppercase text-muted-foreground">Einfügen</Label>
                  <Select value={insertPos} onValueChange={setInsertPos}>
                    <SelectTrigger className="h-7 text-xs w-[180px]"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="end" className="text-xs">Ans Ende anhängen</SelectItem>
                      <SelectItem value="top" className="text-xs">Ganz oben einfügen</SelectItem>
                      {existingSections.map((sec, i) => (
                        <SelectItem key={sec.id} value={String(i)} className="text-xs">
                          Nach „{sec.title || `Sektion ${i + 1}`}"
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Button size="sm" disabled={disabled} onClick={applyAll}>
                    <Check className="h-3.5 w-3.5 mr-1" />Alle übernehmen
                  </Button>
                </div>
              </div>

              <p className="text-[10px] text-muted-foreground flex items-center gap-1">
                <GripVertical className="h-3 w-3" /> Reihenfolge per Drag&amp;Drop ändern
              </p>

              {suggestions.map((sug) => {
                const usedKeys = extractMergeKeys(sug.body);
                const validKeys = usedKeys.filter((k) => knownKeys.has(k));
                const invalidKeys = usedKeys.filter((k) => !knownKeys.has(k));
                return (
                  <div
                    key={sug.id}
                    draggable={!disabled}
                    onDragStart={() => onDragStart(sug.id)}
                    onDragOver={onDragOver}
                    onDrop={() => onDrop(sug.id)}
                    className={`border rounded-md p-2.5 space-y-2 bg-muted/20 ${dragId === sug.id ? "opacity-50" : ""}`}
                  >
                    <div className="flex items-center gap-2">
                      <GripVertical className="h-4 w-4 text-muted-foreground cursor-grab shrink-0" />
                      <Input
                        value={sug.title}
                        onChange={(e) => updateSuggestion(sug.id, { title: e.target.value })}
                        className="h-7 text-sm font-medium"
                        disabled={disabled}
                      />
                      <Button size="sm" variant="ghost" disabled={disabled} onClick={() => removeSuggestion(sug.id)}>
                        Verwerfen
                      </Button>
                      <Button size="sm" disabled={disabled} onClick={() => applyOne(sug.id)}>
                        <Check className="h-3.5 w-3.5 mr-1" />Übernehmen
                      </Button>
                    </div>
                    <div className="grid sm:grid-cols-2 gap-2">
                      <div>
                        <Label className="text-[10px] uppercase text-muted-foreground">Ziel</Label>
                        <Input
                          value={sug.goal}
                          onChange={(e) => updateSuggestion(sug.id, { goal: e.target.value })}
                          className="h-7 text-xs"
                          disabled={disabled}
                        />
                      </div>
                      <div>
                        <Label className="text-[10px] uppercase text-muted-foreground">Trigger-Wörter</Label>
                        <Input
                          value={sug.trigger_keywords.join(", ")}
                          onChange={(e) =>
                            updateSuggestion(sug.id, {
                              trigger_keywords: e.target.value.split(",").map((t) => t.trim()).filter(Boolean),
                            })
                          }
                          className="h-7 text-xs"
                          disabled={disabled}
                        />
                      </div>
                    </div>
                    <Textarea
                      value={sug.body}
                      onChange={(e) => updateSuggestion(sug.id, { body: e.target.value })}
                      rows={4}
                      className="font-serif text-sm"
                      disabled={disabled}
                    />

                    {/* Merge-Felder Übersicht */}
                    {(validKeys.length > 0 || invalidKeys.length > 0) && (
                      <div className="flex flex-wrap gap-1 items-center pt-1 border-t border-dashed">
                        <span className="text-[10px] uppercase text-muted-foreground mr-1">Merge-Felder:</span>
                        {validKeys.map((k) => (
                          <Badge key={k} variant="secondary" className="text-[10px] gap-1">
                            {`{{${k}}}`}
                            <button
                              type="button"
                              disabled={disabled}
                              onClick={() => replaceKey(sug.id, k, null)}
                              className="hover:text-rose-600"
                              title="Aus Body entfernen"
                            >
                              <X className="h-2.5 w-2.5" />
                            </button>
                          </Badge>
                        ))}
                        {invalidKeys.map((k) => (
                          <Popover key={k}>
                            <PopoverTrigger asChild>
                              <button
                                type="button"
                                disabled={disabled}
                                className="text-[10px] inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-rose-300 bg-rose-50 dark:bg-rose-950/30 text-rose-800 dark:text-rose-200 hover:bg-rose-100"
                                title="Unbekanntes Feld — anklicken zum Mappen oder Entfernen"
                              >
                                <AlertCircle className="h-3 w-3" />
                                {`{{${k}}}`}
                              </button>
                            </PopoverTrigger>
                            <PopoverContent className="w-[280px] p-2 space-y-2" align="start">
                              <p className="text-xs">
                                <strong>{`{{${k}}}`}</strong> ist nicht im System.
                                Auf gültiges Feld mappen oder entfernen.
                              </p>
                              <Select onValueChange={(v) => replaceKey(sug.id, k, v)}>
                                <SelectTrigger className="h-7 text-xs"><SelectValue placeholder="Auf Feld mappen …" /></SelectTrigger>
                                <SelectContent>
                                  {mergeFields.map((f) => (
                                    <SelectItem key={f.key} value={f.key} className="text-xs">
                                      {f.label} <span className="text-muted-foreground">({f.key})</span>
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                              <Button
                                size="sm"
                                variant="ghost"
                                className="w-full h-7 text-xs text-rose-600"
                                onClick={() => replaceKey(sug.id, k, null)}
                              >
                                <X className="h-3 w-3 mr-1" />Platzhalter entfernen
                              </Button>
                            </PopoverContent>
                          </Popover>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
