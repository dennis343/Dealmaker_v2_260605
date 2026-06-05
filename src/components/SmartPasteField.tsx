import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { Sparkles, Loader2, Upload, Camera, X } from "lucide-react";

export type ParsedContact = {
  first_name?: string;
  last_name?: string;
  email?: string;
  phone?: string;
  company?: string;
  city?: string;
  country?: string;
  title?: string;
  occasion?: string;
  debt_amount?: number | null;
  debt_country?: string;
  urgency_level?: string;
  free_text?: string;
  confidence?: number | null;
};

interface Props {
  onApply: (parsed: ParsedContact) => void;
  preserveKeys?: string[];
  hint?: string;
}

const MAX_BYTES = 6 * 1024 * 1024; // 6MB original

async function fileToDataUrl(file: File): Promise<string> {
  // Downscale large images client-side to keep payload small & speed up OCR.
  const blob = await downscaleImage(file, 1600, 0.85).catch(() => file);
  return await new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

async function loadImage(file: File): Promise<{ width: number; height: number; draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void } | null> {
  const bmp = await createImageBitmap(file).catch(() => null);
  if (bmp) return { width: bmp.width, height: bmp.height, draw: (ctx, w, h) => ctx.drawImage(bmp, 0, 0, w, h) };
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error("img load failed"));
      i.src = url;
    });
    const width = img.naturalWidth || 1024;
    const height = img.naturalHeight || 1024;
    return { width, height, draw: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h) };
  } catch { return null; }
  finally { setTimeout(() => URL.revokeObjectURL(url), 5000); }
}

async function downscaleImage(file: File, maxDim: number, quality: number): Promise<Blob> {
  if (!file.type.startsWith("image/")) return file;
  const loaded = await loadImage(file);
  if (!loaded) return file;
  const scale = Math.min(1, maxDim / Math.max(loaded.width, loaded.height));
  const w = Math.max(1, Math.round(loaded.width * scale));
  const h = Math.max(1, Math.round(loaded.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return file;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, w, h);
  loaded.draw(ctx, w, h);
  return await new Promise<Blob>((resolve) => {
    canvas.toBlob((b) => resolve(b ?? file), "image/jpeg", quality);
  });
}

export function SmartPasteField({ onApply, hint }: Props) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [autoTriggered, setAutoTriggered] = useState(false);
  const [imageData, setImageData] = useState<string>("");
  const [imageName, setImageName] = useState<string>("");
  const fileRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);

  const run = async (raw?: string, image?: string) => {
    const t = (raw ?? text).trim();
    const img = image ?? imageData;
    if (t.length < 3 && !img) {
      toast.error("Bitte Text einfügen oder Bild auswählen.");
      return;
    }
    setBusy(true);
    try {
      const { data, error } = await supabase.functions.invoke("parse-contact-text", {
        body: { text: t, image: img || undefined },
      });
      if (error) throw error;
      if (!data?.ok) throw new Error(data?.error ?? "Extraktion fehlgeschlagen");
      const parsed = data.data as ParsedContact;
      onApply(parsed);
      const filled = Object.entries(parsed).filter(([k, v]) =>
        k !== "confidence" && v !== "" && v !== null && v !== undefined,
      ).length;
      toast.success(`${filled} Feld${filled === 1 ? "" : "er"} ${img ? "aus Bild" : "aus Text"} übernommen`);
      setText("");
      setImageData("");
      setImageName("");
    } catch (e: any) {
      toast.error(e?.message ?? "Fehler bei der Extraktion");
    } finally {
      setBusy(false);
    }
  };

  const handleFile = async (f: File | undefined | null, autoRun: boolean) => {
    if (!f) return;
    if (!f.type.startsWith("image/")) { toast.error("Nur Bilddateien sind erlaubt."); return; }
    if (f.size > MAX_BYTES) { toast.error("Bild ist zu groß (max 6 MB)."); return; }
    try {
      const url = await fileToDataUrl(f);
      setImageData(url);
      setImageName(f.name || "Bild");
      if (autoRun) void run(undefined, url);
    } catch {
      toast.error("Bild konnte nicht gelesen werden.");
    }
  };

  return (
    <div className="rounded-lg border-2 border-dashed border-primary/50 bg-primary/5 p-4 space-y-3">
      <div className="flex items-start gap-2">
        <Sparkles className="h-5 w-5 text-primary mt-0.5 shrink-0" />
        <div className="flex-1">
          <div className="text-sm font-semibold">Smart-Einfügen — Text oder Bild automatisch erkennen</div>
          <p className="text-xs text-muted-foreground mt-0.5">
            E-Mail-Signatur, Visitenkarte, Web-Snippet oder Notiz einfügen — oder ein Foto/Screenshot hochladen (OCR). Die KI füllt die Felder unten automatisch aus.
          </p>
        </div>
      </div>
      <Textarea
        rows={5}
        value={text}
        placeholder={"Beispiel:\nMax Mustermann\nMustermann GmbH\nmax@example.com\n+49 30 1234567\nBerlin, Deutschland"}
        onChange={(e) => setText(e.target.value)}
        onPaste={(e) => {
          // Image in clipboard (e.g. screenshot)
          const item = Array.from(e.clipboardData?.items ?? []).find((i) => i.type.startsWith("image/"));
          if (item) {
            const f = item.getAsFile();
            if (f) { e.preventDefault(); void handleFile(f, true); return; }
          }
          const pasted = e.clipboardData?.getData("text") ?? "";
          if (!autoTriggered && pasted.trim().length >= 20 && text.trim().length === 0) {
            setAutoTriggered(true);
            setTimeout(() => { setText(pasted); void run(pasted); }, 0);
            e.preventDefault();
          }
        }}
        className="text-sm bg-background"
      />

      {imageData ? (
        <div className="flex items-center gap-3 rounded-md border bg-background p-2">
          <img src={imageData} alt="Vorschau" className="h-14 w-14 rounded object-cover border" />
          <div className="flex-1 text-xs">
            <div className="font-medium truncate">{imageName}</div>
            <div className="text-muted-foreground">Bereit für OCR-Analyse</div>
          </div>
          <Button type="button" size="icon" variant="ghost" onClick={() => { setImageData(""); setImageName(""); }} aria-label="Bild entfernen">
            <X className="h-4 w-4" />
          </Button>
        </div>
      ) : null}

      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => { void handleFile(e.target.files?.[0], false); e.target.value = ""; }}
      />
      <input
        ref={cameraRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => { void handleFile(e.target.files?.[0], true); e.target.value = ""; }}
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Button type="button" size="sm" variant="outline" onClick={() => fileRef.current?.click()} disabled={busy}>
            <Upload className="h-4 w-4 mr-2" /> Bild hochladen
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={() => cameraRef.current?.click()} disabled={busy}>
            <Camera className="h-4 w-4 mr-2" /> Foto aufnehmen
          </Button>
        </div>
        <Button type="button" size="sm" onClick={() => run()} disabled={busy || (text.trim().length < 3 && !imageData)}>
          {busy ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Sparkles className="h-4 w-4 mr-2" />}
          {busy ? "Analysiere …" : "Felder ausfüllen"}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">{hint ?? "Auto-Erkennung beim Einfügen/Foto — oder manuell starten."}</p>
    </div>
  );
}
