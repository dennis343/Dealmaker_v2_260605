import { useState, useRef } from "react";
import { useRouterState } from "@tanstack/react-router";
import { Camera, Paperclip, X, Send, Loader2, Bug, Lightbulb, MessageSquare, AlertTriangle } from "lucide-react";
import { z } from "zod";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { SelectionCaptureV2 } from "@/components/feedback/SelectionCaptureV2";
import { getErrorLog, type TrackedError } from "@/lib/errorLogger";

type FeedbackType = "bug" | "feature_request" | "other";
type Severity = "low" | "medium" | "high" | "critical";

const schema = z.object({
  title: z.string().trim().min(3, "Mindestens 3 Zeichen").max(140),
  description: z.string().trim().min(10, "Mindestens 10 Zeichen").max(4000),
});

const MAX_FILE_SIZE = 10 * 1024 * 1024;
const MAX_FILES = 5;

const TYPE_META: Record<FeedbackType, { label: string; icon: typeof Bug; color: string }> = {
  bug: { label: "Fehler melden", icon: Bug, color: "text-destructive" },
  feature_request: { label: "Feature wünschen", icon: Lightbulb, color: "text-amber-500" },
  other: { label: "Sonstiges", icon: MessageSquare, color: "text-muted-foreground" },
};

export function FeedbackWidget() {
  const { user, membership } = useAuth();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const [open, setOpen] = useState(false);
  const [type, setType] = useState<FeedbackType>("bug");
  const [severity, setSeverity] = useState<Severity>("medium");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [refMode, setRefMode] = useState<"current" | "custom">("current");
  const [customUrl, setCustomUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const recentErrors: TrackedError[] = open
    ? getErrorLog().filter((e) => e.severity === "error" || e.severity === "critical").slice(-5).reverse()
    : [];
  const latestError = recentErrors[0];

  if (!user || !membership) return null;

  const reset = () => {
    setType("bug"); setSeverity("medium"); setTitle(""); setDescription("");
    setFiles([]); setRefMode("current"); setCustomUrl("");
  };

  const addFiles = (incoming: FileList | File[]) => {
    const arr = Array.from(incoming);
    const valid: File[] = [];
    for (const f of arr) {
      if (f.size > MAX_FILE_SIZE) {
        toast.error(`${f.name} ist größer als 10 MB.`);
        continue;
      }
      valid.push(f);
    }
    setFiles((prev) => {
      const next = [...prev, ...valid].slice(0, MAX_FILES);
      if (prev.length + valid.length > MAX_FILES) toast.error(`Maximal ${MAX_FILES} Dateien.`);
      return next;
    });
  };

  const startSelection = () => {
    setOpen(false);
    window.setTimeout(() => setSelecting(true), 120);
  };

  const handleSelectionConfirm = (blob: Blob) => {
    const file = new File([blob], `screenshot-${Date.now()}.png`, { type: "image/png" });
    addFiles([file]);
    toast.success("Auswahl erfasst");
    setSelecting(false);
    setOpen(true);
  };

  const handleSelectionCancel = () => {
    setSelecting(false);
    setOpen(true);
  };

  const submit = async () => {
    const parsed = schema.safeParse({ title, description });
    if (!parsed.success) {
      toast.error(parsed.error.issues[0].message);
      return;
    }
    let pageUrl: string;
    if (refMode === "custom") {
      try { pageUrl = new URL(customUrl.trim()).toString(); }
      catch { toast.error("Ungültige URL"); return; }
    } else {
      pageUrl = typeof window !== "undefined" ? window.location.href : path;
    }
    setBusy(true);
    try {
      const { data: fb, error: insertErr } = await supabase
        .from("feedback_items")
        .insert({
          reporter_id: user.id,
          organization_id: membership.organization_id,
          type, severity,
          title: parsed.data.title,
          description: parsed.data.description,
          page_url: pageUrl,
          user_agent: typeof navigator !== "undefined" ? navigator.userAgent : null,
          recent_errors: recentErrors.length > 0 ? (recentErrors as never) : null,
        })
        .select("id").single();
      if (insertErr || !fb) throw insertErr ?? new Error("Insert fehlgeschlagen");

      for (const f of files) {
        const path = `${fb.id}/${Date.now()}-${f.name.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
        const { error: upErr } = await supabase.storage
          .from("feedback-attachments")
          .upload(path, f, { contentType: f.type, upsert: false });
        if (upErr) { console.error(upErr); continue; }
        await supabase.from("feedback_attachments").insert({
          feedback_id: fb.id, uploader_id: user.id, storage_path: path,
          original_filename: f.name, mime_type: f.type, size_bytes: f.size,
          is_screenshot: f.name.startsWith("screenshot-"),
        });
      }
      toast.success("Vielen Dank für dein Feedback!");
      reset();
      setOpen(false);
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Unbekannter Fehler");
    } finally {
      setBusy(false);
    }
  };

  const Icon = TYPE_META[type].icon;

  return (
    <>
      {selecting && (
        <SelectionCaptureV2 onConfirm={handleSelectionConfirm} onCancel={handleSelectionCancel} />
      )}
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Bug oder Feedback melden"
        title="Bug oder Feedback melden"
        data-screenshot-hide
        className="fixed z-40 right-0 top-1/2 -translate-y-1/2 h-12 w-12 rounded-l-xl bg-primary text-primary-foreground shadow-lg hover:shadow-xl active:scale-95 transition-all flex items-center justify-center"
      >
        <Bug className="h-5 w-5" strokeWidth={2.2} />
        <span className="sr-only">Bug oder Feedback melden</span>
      </button>

      <Dialog open={open} onOpenChange={(o) => !busy && !selecting && setOpen(o)}>
        <DialogContent className="max-w-lg w-[calc(100vw-1.5rem)] sm:w-full max-h-[92dvh] overflow-y-auto rounded-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Icon className={`h-5 w-5 ${TYPE_META[type].color}`} />
              Feedback senden
            </DialogTitle>
            <DialogDescription>
              Hilf uns, die Anwendung besser zu machen. Was möchtest du melden?
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <Tabs value={type} onValueChange={(v) => setType(v as FeedbackType)}>
              <TabsList className="grid grid-cols-3 w-full">
                <TabsTrigger value="bug" className="gap-1.5 text-xs sm:text-sm"><Bug className="h-3.5 w-3.5" /> Fehler</TabsTrigger>
                <TabsTrigger value="feature_request" className="gap-1.5 text-xs sm:text-sm"><Lightbulb className="h-3.5 w-3.5" /> Wunsch</TabsTrigger>
                <TabsTrigger value="other" className="gap-1.5 text-xs sm:text-sm"><MessageSquare className="h-3.5 w-3.5" /> Sonst.</TabsTrigger>
              </TabsList>
            </Tabs>

            {type === "bug" && (
              <div className="space-y-1.5">
                <Label className="text-xs">Schweregrad</Label>
                <Select value={severity} onValueChange={(v) => setSeverity(v as Severity)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="low">Niedrig — kosmetisch</SelectItem>
                    <SelectItem value="medium">Mittel — stört, aber umgehbar</SelectItem>
                    <SelectItem value="high">Hoch — Funktion blockiert</SelectItem>
                    <SelectItem value="critical">Kritisch — App unbenutzbar</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="fb-title" className="text-xs">Titel</Label>
              <Input id="fb-title" value={title} onChange={(e) => setTitle(e.target.value)}
                placeholder={type === "bug" ? "Was ist passiert?" : type === "feature_request" ? "Was wünschst du dir?" : "Worum geht's?"}
                maxLength={140} />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="fb-desc" className="text-xs">Beschreibung</Label>
              <Textarea id="fb-desc" value={description} onChange={(e) => setDescription(e.target.value)}
                placeholder={type === "bug" ? "Was hast du erwartet, was ist stattdessen passiert? Schritte zum Reproduzieren?" : "Beschreibe deinen Wunsch möglichst konkret."}
                rows={5} maxLength={4000} />
              <div className="text-[11px] text-muted-foreground text-right">{description.length} / 4000</div>
            </div>

            <div className="space-y-2">
              <Label className="text-xs">Worauf bezieht sich das?</Label>
              <Tabs value={refMode} onValueChange={(v) => setRefMode(v as "current" | "custom")}>
                <TabsList className="grid grid-cols-2 w-full">
                  <TabsTrigger value="current" className="text-xs">Aktuelle Seite</TabsTrigger>
                  <TabsTrigger value="custom" className="text-xs">Anderer Link</TabsTrigger>
                </TabsList>
              </Tabs>
              {refMode === "current" ? (
                <p className="text-[11px] text-muted-foreground break-all bg-muted/40 rounded-md px-2 py-1.5">
                  📍 {typeof window !== "undefined" ? window.location.href : path}
                </p>
              ) : (
                <Input value={customUrl} onChange={(e) => setCustomUrl(e.target.value)}
                  placeholder="https://pvb.eskalator.app/..." inputMode="url" />
              )}
            </div>

            <div className="space-y-2">
              <Label className="text-xs">Anhänge</Label>
              <div className="flex flex-wrap gap-2">
                <Button type="button" size="sm" variant="outline" onClick={startSelection}
                  disabled={selecting || files.length >= MAX_FILES} className="gap-1.5">
                  {selecting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />} Auswahl erfassen
                </Button>
                <Button type="button" size="sm" variant="outline" onClick={() => fileInputRef.current?.click()}
                  disabled={files.length >= MAX_FILES} className="gap-1.5">
                  <Paperclip className="h-4 w-4" /> Datei
                </Button>
                <input ref={fileInputRef} type="file" className="hidden" multiple
                  accept="image/*,.pdf,.txt,.log,.json"
                  onChange={(e) => e.target.files && addFiles(e.target.files)} />
              </div>
              {files.length > 0 && (
                <div className="space-y-1.5">
                  {files.map((f, i) => (
                    <div key={i} className="flex items-center justify-between gap-2 text-xs bg-muted rounded-md px-2 py-1.5">
                      <span className="truncate flex-1 text-foreground">
                        {f.name.startsWith("screenshot-") && "📸 "}{f.name}
                        <span className="text-muted-foreground ml-1">({(f.size / 1024).toFixed(0)} KB)</span>
                      </span>
                      <button type="button" onClick={() => setFiles((p) => p.filter((_, idx) => idx !== i))}
                        className="text-muted-foreground hover:text-foreground" aria-label="Entfernen">
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
              <p className="text-[11px] text-muted-foreground">Max. 5 Dateien · 10 MB pro Datei · Bilder, PDF, Logs</p>
            </div>

            {type === "bug" && latestError && (
              <div className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 space-y-1">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-destructive">
                  <AlertTriangle className="h-3.5 w-3.5" /> Automatisch erkannter Fehlercode wird mitgesendet
                </div>
                <p className="text-[11px] text-foreground/80 font-mono break-all line-clamp-2">
                  [{latestError.scope}] {latestError.message}
                </p>
                {recentErrors.length > 1 && (
                  <p className="text-[10px] text-muted-foreground">+ {recentErrors.length - 1} weitere kürzliche Fehler</p>
                )}
              </div>
            )}

            <p className="text-[11px] text-muted-foreground border-t pt-3">
              Übermittelt wird zusätzlich: Browser-Info{type === "bug" && recentErrors.length > 0 ? " & Fehlercodes aus dem Logging" : ""}.
            </p>
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" onClick={() => setOpen(false)} disabled={busy}>Abbrechen</Button>
            <Button onClick={submit} disabled={busy} className="gap-2">
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Senden
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
