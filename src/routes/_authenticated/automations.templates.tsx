import { createFileRoute } from "@tanstack/react-router";
import { useRef, useState, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { toast } from "sonner";
import { Mail, Plus, Trash2, Eye, Pencil } from "lucide-react";
import { listEmailTemplates, upsertEmailTemplate, deleteEmailTemplate } from "@/lib/email-templates.functions";

export const Route = createFileRoute("/_authenticated/automations/templates")({
  component: Page,
  head: () => ({ meta: [{ title: "E-Mail-Vorlagen" }] }),
});


function Page() {
  const qc = useQueryClient();
  const list = useServerFn(listEmailTemplates);
  const upsert = useServerFn(upsertEmailTemplate);
  const del = useServerFn(deleteEmailTemplate);
  const { data, isLoading } = useQuery({ queryKey: ["email-templates"], queryFn: () => list() });
  const templates: any[] = data?.templates ?? [];
  const [editing, setEditing] = useState<any | null>(null);

  const m = useMutation({
    mutationFn: async (fn: () => Promise<any>) => fn(),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["email-templates"] }),
  });

  function startNew() {
    setEditing({ name: "", subject_template: "", body_template: "Hallo {{lead.name}},\n\n", is_active: true });
  }

  async function save() {
    if (!editing.name || !editing.subject_template || !editing.body_template) {
      toast.error("Name, Betreff und Inhalt sind Pflicht."); return;
    }
    try {
      await upsert({ data: editing });
      toast.success("Gespeichert");
      setEditing(null);
      qc.invalidateQueries({ queryKey: ["email-templates"] });
    } catch (e: any) { toast.error(e.message); }
  }

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-6xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-serif text-2xl sm:text-3xl">E-Mail-Vorlagen</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Vorlagen für Phasen-Automationen. Variablen werden beim Versand automatisch ersetzt; fehlt eine Variable, wird die E-Mail
            sicherheitshalber als Entwurf hinterlegt.
          </p>
        </div>
        <Button onClick={startNew} className="w-full sm:w-auto shrink-0"><Plus className="h-4 w-4 mr-1" />Neue Vorlage</Button>
      </div>

      <div className="grid lg:grid-cols-3 gap-4">
        <Card className="p-4 lg:col-span-1">
          <h3 className="font-medium mb-3 flex items-center gap-2"><Mail className="h-4 w-4" />Vorhandene Vorlagen</h3>
          {isLoading ? (
            <p className="text-sm text-muted-foreground">Lade...</p>
          ) : templates.length === 0 ? (
            <p className="text-sm text-muted-foreground">Noch keine Vorlagen.</p>
          ) : (
            <ul className="space-y-1">
              {templates.map((t) => (
                <li key={t.id}>
                  <button
                    onClick={() => setEditing({ ...t })}
                    className={`w-full text-left p-2 rounded hover:bg-muted text-sm ${editing?.id === t.id ? "bg-muted" : ""}`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-medium">{t.name}</span>
                      {!t.is_active && <Badge variant="outline" className="text-xs">inaktiv</Badge>}
                    </div>
                    <div className="text-xs text-muted-foreground truncate">{t.subject_template}</div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="p-5 lg:col-span-2">
          {!editing ? (
            <div className="text-sm text-muted-foreground py-12 text-center">
              Wähle links eine Vorlage oder erstelle eine neue.
            </div>
          ) : (
            <TemplateEditor editing={editing} setEditing={setEditing} save={save} del={del} qc={qc} />
          )}
        </Card>
      </div>
    </div>
  );
}

const SAMPLE_VARS: Record<string, string> = {
  "lead.name": "Anna Beispiel",
  "lead.email": "anna@example.com",
  "lead.phone": "+49 170 1234567",
  "owner.name": "Max Berater",
  "owner.email": "max@firma.de",
  "video.meeting_url": "https://meet.example.com/abc-defg-hij",
};

function renderTemplate(text: string): { rendered: string; missing: string[] } {
  const missing: string[] = [];
  const rendered = (text ?? "").replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_, k) => {
    const v = SAMPLE_VARS[k];
    if (v === undefined) { missing.push(k); return `{{${k}}}`; }
    return v;
  });
  return { rendered, missing };
}

function TemplateEditor({ editing, setEditing, save, del, qc }: any) {
  const bodyRef = useRef<HTMLTextAreaElement | null>(null);

  function insertAtCursor(snippet: string) {
    const ta = bodyRef.current;
    const current = editing.body_template ?? "";
    if (!ta) {
      setEditing({ ...editing, body_template: current + snippet });
      return;
    }
    const start = ta.selectionStart ?? current.length;
    const end = ta.selectionEnd ?? current.length;
    const next = current.slice(0, start) + snippet + current.slice(end);
    setEditing({ ...editing, body_template: next });
    requestAnimationFrame(() => {
      ta.focus();
      const pos = start + snippet.length;
      ta.setSelectionRange(pos, pos);
    });
  }

  const preview = useMemo(() => ({
    subject: renderTemplate(editing.subject_template ?? ""),
    body: renderTemplate(editing.body_template ?? ""),
  }), [editing.subject_template, editing.body_template]);

  const charCount = (editing.body_template ?? "").length;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="font-medium">{editing.id ? "Vorlage bearbeiten" : "Neue Vorlage"}</h3>
        <div className="flex items-center gap-2">
          <Label htmlFor="active" className="text-xs">Aktiv</Label>
          <Switch id="active" checked={editing.is_active ?? true}
            onCheckedChange={(v: boolean) => setEditing({ ...editing, is_active: v })} />
        </div>
      </div>
      <div>
        <Label className="text-xs">Name</Label>
        <Input value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} placeholder="z. B. Termin-Bestätigung" />
      </div>
      <div>
        <Label className="text-xs">Betreff</Label>
        <Input value={editing.subject_template}
          onChange={(e) => setEditing({ ...editing, subject_template: e.target.value })}
          placeholder="Termin-Bestätigung für {{lead.name}}" />
      </div>

      <Tabs defaultValue="edit">
        <TabsList className="w-full sm:w-auto">
          <TabsTrigger value="edit" className="flex-1 sm:flex-none"><Pencil className="h-3.5 w-3.5 mr-1" />Bearbeiten</TabsTrigger>
          <TabsTrigger value="preview" className="flex-1 sm:flex-none"><Eye className="h-3.5 w-3.5 mr-1" />Vorschau</TabsTrigger>
        </TabsList>

        <TabsContent value="edit" className="mt-3 space-y-2">
          <div className="flex flex-wrap gap-1">
            {[
              { label: "Begrüßung", snippet: "Hallo {{lead.name}},\n\n" },
              { label: "Termin-Link-Zeile", snippet: "\n\nDein Meeting-Link: {{video.meeting_url}}\n" },
              { label: "Signatur", snippet: "\n\nViele Grüße,\n{{owner.name}}\n{{owner.email}}\n" },
              { label: "Trennlinie", snippet: "\n\n---\n\n" },
            ].map((s) => (
              <Button key={s.label} type="button" variant="outline" size="sm" className="h-7 text-xs"
                onClick={() => insertAtCursor(s.snippet)}>
                + {s.label}
              </Button>
            ))}
          </div>
          <Textarea ref={bodyRef} rows={14} value={editing.body_template}
            onChange={(e) => setEditing({ ...editing, body_template: e.target.value })}
            className="font-mono text-sm" />
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>{charCount} Zeichen</span>
            {preview.body.missing.length > 0 && (
              <span className="text-amber-600 dark:text-amber-400">
                {preview.body.missing.length} unbekannte Variable(n): {preview.body.missing.join(", ")}
              </span>
            )}
          </div>
          <div className="rounded border p-3 bg-muted/40">
            <p className="text-xs font-medium mb-2">Variable einfügen (an Cursor-Position):</p>
            <div className="flex flex-wrap gap-1">
              {Object.keys(SAMPLE_VARS).map((v) => (
                <button key={v} type="button"
                  onClick={() => insertAtCursor(`{{${v}}}`)}
                  className="text-xs font-mono px-2 py-1 rounded bg-background border hover:bg-accent">
                  {`{{${v}}}`}
                </button>
              ))}
            </div>
          </div>
        </TabsContent>

        <TabsContent value="preview" className="mt-3">
          <div className="rounded border divide-y text-sm bg-background">
            <div className="p-3"><span className="text-xs text-muted-foreground">Betreff:</span><br />{preview.subject.rendered}</div>
            <pre className="p-3 whitespace-pre-wrap font-sans text-sm">{preview.body.rendered}</pre>
            {(preview.subject.missing.length + preview.body.missing.length) > 0 && (
              <div className="p-3 bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200 text-xs">
                Beim echten Versand fehlende Variablen werden als Entwurf abgelegt.
              </div>
            )}
          </div>
          <p className="text-xs text-muted-foreground mt-2">Vorschau mit Beispiel-Daten – beim Versand werden echte Lead-/Owner-Daten verwendet.</p>
        </TabsContent>
      </Tabs>

      <div className="flex flex-col-reverse sm:flex-row sm:justify-between gap-2">
        <Button onClick={save} className="w-full sm:w-auto">Speichern</Button>
        <div className="flex gap-2 justify-end">
          <Button variant="ghost" onClick={() => setEditing(null)}>Abbrechen</Button>
          {editing.id && (
            <Button variant="destructive" size="sm"
              onClick={async () => {
                if (!confirm("Vorlage löschen?")) return;
                try { await del({ data: { id: editing.id } }); toast.success("Gelöscht"); setEditing(null);
                  qc.invalidateQueries({ queryKey: ["email-templates"] });
                } catch (e: any) { toast.error(e.message); }
              }}>
              <Trash2 className="h-4 w-4 mr-1" />Löschen
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

