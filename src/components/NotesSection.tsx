import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { formatDateTimeCET } from "@/lib/format-date";
import { StickyNote, Lock, EyeOff, Trash2, CalendarPlus, CheckCircle2 } from "lucide-react";

type Visibility = "normal" | "sensitive" | "admin_only";

type Appointment = {
  title: string;
  description?: string | null;
  suggested_at_iso?: string | null;
  suggested_when_text?: string | null;
};

const KPI_LABELS: Record<string, string> = {
  conversation_quality_score: "Gesprächsqualität",
  closing_probability: "Abschluss-Wahrscheinlichkeit",
  appointment_probability: "Termin-Wahrscheinlichkeit",
  resistance_level: "Widerstand des Kunden",
  stress_indicator_level: "Stress-Indikator",
  positive_signal_level: "Positive Signale",
  seller_dominance: "Redeanteil Verkäufer",
  customer_openness: "Offenheit des Kunden",
};
function kpiBucket(v: number): string {
  if (v >= 75) return "sehr hoch";
  if (v >= 55) return "hoch";
  if (v >= 35) return "mittel";
  if (v >= 15) return "niedrig";
  return "sehr niedrig";
}
/** Replace machine-readable lines (raw JSON, "Sentiment: x") with plain German. */
function humanizeNoteText(text: string): string {
  if (!text) return text;
  let out = text;
  out = out.replace(/KPI-Mittelwerte:\s*(\{[^}]*\})/g, (_m, jsonStr) => {
    try {
      const obj = JSON.parse(jsonStr);
      const lines = Object.entries(obj)
        .filter(([k, v]) => KPI_LABELS[k] && typeof v === "number")
        .map(([k, v]) => `  • ${KPI_LABELS[k]}: ${v}/100 (${kpiBucket(v as number)})`);
      if (lines.length === 0) return "";
      return ["Wirkungs-Kennzahlen (Mittelwerte 0–100, KI-Einschätzung):", ...lines].join("\n");
    } catch {
      return "";
    }
  });
  out = out.replace(/^Sentiment:\s*/gm, "Stimmung im Gespräch: ");
  // Entfernt den redundanten Compliance-Hinweis aus bestehenden Notizen
  out = out.replace(/^\s*Hinweis:\s*KI-gestützte Wirkungseinschätzung[^\n]*\n?/gm, "");
  return out.replace(/\n{3,}/g, "\n\n").trimEnd();
}


export function NotesSection({ caseId, organizationId }: { caseId: string; organizationId: string }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [text, setText] = useState("");
  const [visibility, setVisibility] = useState<Visibility>("normal");
  const [saving, setSaving] = useState(false);
  const [adopted, setAdopted] = useState<Record<string, boolean>>({});

  const { data: notes } = useQuery({
    queryKey: ["notes", caseId],
    queryFn: async () => {
      const { data, error } = await supabase.from("notes")
        .select("id, note_text, visibility, created_at, user_id, metadata, profiles:user_id(full_name, email)")
        .eq("case_id", caseId).is("deleted_at", null)
        .order("created_at", { ascending: false }).limit(50);
      if (error) throw error;
      return data ?? [];
    },
  });

  const submit = async () => {
    if (!text.trim()) return;
    setSaving(true);
    const { error } = await supabase.from("notes").insert({
      organization_id: organizationId, case_id: caseId,
      user_id: user?.id, note_text: text.trim(), visibility: visibility as any,
    });
    setSaving(false);
    if (error) { toast.error(error.message); return; }
    setText(""); setVisibility("normal");
    qc.invalidateQueries({ queryKey: ["notes", caseId] });
    toast.success("Notiz gespeichert");
  };

  const remove = async (id: string) => {
    const { error } = await supabase.from("notes").update({ deleted_at: new Date().toISOString() }).eq("id", id);
    if (error) { toast.error(error.message); return; }
    qc.invalidateQueries({ queryKey: ["notes", caseId] });
  };

  const adoptAppointment = async (noteId: string, idx: number, appt: Appointment, contactId: string | null) => {
    const key = `${noteId}:${idx}`;
    const dueIso = appt.suggested_at_iso
      ? appt.suggested_at_iso
      : new Date(Date.now() + 2 * 86_400_000).toISOString();
    const descParts = [
      appt.description ? appt.description : null,
      appt.suggested_when_text && !appt.suggested_at_iso ? `Vorgeschlagen: ${appt.suggested_when_text}` : null,
      "Übernommen aus KI-Anruf-Zusammenfassung.",
    ].filter(Boolean);
    const { error } = await supabase.from("tasks").insert({
      organization_id: organizationId,
      case_id: caseId,
      contact_id: contactId,
      title: `Folgetermin: ${appt.title}`.slice(0, 160),
      description: descParts.join("\n\n").slice(0, 1000),
      due_at: dueIso,
      priority: "medium" as any,
      type: "appointment" as any,
      assigned_to: user?.id ?? null,
      created_by: user?.id ?? null,
      status: "open" as any,
    });
    if (error) {
      // retry without "appointment" type if the enum doesn't include it
      const { error: e2 } = await supabase.from("tasks").insert({
        organization_id: organizationId,
        case_id: caseId,
        contact_id: contactId,
        title: `Folgetermin: ${appt.title}`.slice(0, 160),
        description: descParts.join("\n\n").slice(0, 1000),
        due_at: dueIso,
        priority: "medium" as any,
        assigned_to: user?.id ?? null,
        created_by: user?.id ?? null,
        status: "open" as any,
      });
      if (e2) { toast.error(e2.message); return; }
    }
    setAdopted((p) => ({ ...p, [key]: true }));
    qc.invalidateQueries({ queryKey: ["tasks"] });
    toast.success("Termin als Aufgabe übernommen");
  };

  const visIcon = (v: string) =>
    v === "admin_only" ? <Lock className="h-3 w-3" /> :
    v === "sensitive" ? <EyeOff className="h-3 w-3" /> : null;

  return (
    <Card className="p-5 lg:col-span-2 min-w-0 overflow-hidden">
      <div className="flex items-center gap-2 mb-3">
        <StickyNote className="h-4 w-4 text-muted-foreground" />
        <h2 className="font-serif text-lg">Notizen</h2>
      </div>
      <div className="space-y-2 mb-4">
        <Textarea placeholder="Neue Notiz …" value={text} onChange={(e) => setText(e.target.value)}
          rows={3} className="resize-none" />
        <div className="flex items-center justify-between gap-2">
          <Select value={visibility} onValueChange={(v) => setVisibility(v as Visibility)}>
            <SelectTrigger className="w-48 h-9"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="normal">Sichtbar für alle</SelectItem>
              <SelectItem value="sensitive">Sensibel (eingeschränkt)</SelectItem>
              <SelectItem value="admin_only">Nur Admins</SelectItem>
            </SelectContent>
          </Select>
          <Button onClick={submit} disabled={!text.trim() || saving}>
            {saving ? "Speichert …" : "Speichern"}
          </Button>
        </div>
      </div>

      {!notes?.length ? (
        <p className="text-sm text-muted-foreground">Noch keine Notizen.</p>
      ) : (
        <ul className="divide-y">
          {notes.map((n: any) => {
            const md = (n.metadata ?? {}) as { follow_up_appointments?: Appointment[] };
            const appts = Array.isArray(md.follow_up_appointments) ? md.follow_up_appointments : [];
            return (
              <li key={n.id} className="py-3 group min-w-0">
                <div className="flex items-start justify-between gap-2 mb-1.5">
                  <div className="text-sm sm:text-base font-semibold tabular-nums text-foreground tracking-tight">
                    {formatDateTimeCET(n.created_at)}
                  </div>
                  {n.user_id === user?.id && (
                    <button onClick={() => remove(n.id)}
                      className="opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-destructive transition shrink-0">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
                <p className="text-sm whitespace-pre-wrap break-words text-foreground/90 min-w-0">{humanizeNoteText(n.note_text)}</p>
                {appts.length > 0 && (
                  <div className="mt-2 space-y-1.5 border-l-2 border-primary/30 pl-3">
                    {appts.map((appt, i) => {
                      const key = `${n.id}:${i}`;
                      const when = appt.suggested_at_iso
                        ? formatDateTimeCET(appt.suggested_at_iso)
                        : (appt.suggested_when_text || "Termin offen");
                      const done = adopted[key];
                      return (
                        <div key={key} className="flex items-start justify-between gap-2 text-sm">
                          <div className="min-w-0 flex-1">
                            <div className="font-medium break-words">📅 {appt.title}</div>
                            <div className="text-xs text-muted-foreground break-words">{when}</div>
                            {appt.description && (
                              <div className="text-xs text-muted-foreground break-words mt-0.5">{appt.description}</div>
                            )}
                          </div>
                          {done ? (
                            <Badge variant="outline" className="shrink-0 gap-1 text-[10px]">
                              <CheckCircle2 className="h-3 w-3" /> Übernommen
                            </Badge>
                          ) : (
                            <Button size="sm" variant="outline" className="shrink-0 h-7 text-xs gap-1"
                              onClick={() => adoptAppointment(n.id, i, appt, null)}>
                              <CalendarPlus className="h-3.5 w-3.5" /> Als Aufgabe übernehmen
                            </Button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
                <p className="mt-1.5 text-xs text-muted-foreground flex items-center gap-2 flex-wrap">
                  <span>{n.profiles?.full_name ?? n.profiles?.email ?? "—"}</span>
                  {n.visibility !== "normal" && (
                    <>
                      <span>·</span>
                      <Badge variant="outline" className="text-[10px] px-1 py-0 flex items-center gap-1">
                        {visIcon(n.visibility)} {n.visibility === "admin_only" ? "Admins" : "sensibel"}
                      </Badge>
                    </>
                  )}
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
