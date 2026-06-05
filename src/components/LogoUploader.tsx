// Phase 4.5 — Logo-Upload in den Storage-Bucket „branding".
import { useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Upload, Loader2, X } from "lucide-react";
import { toast } from "sonner";

export function LogoUploader({
  orgId,
  value,
  onChange,
}: {
  orgId: string;
  value: string | null;
  onChange: (url: string | null) => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  const checkDimensions = (file: File): Promise<boolean> =>
    new Promise((resolve) => {
      if (file.type === "image/svg+xml") return resolve(true);
      const img = new Image();
      const url = URL.createObjectURL(file);
      img.onload = () => {
        URL.revokeObjectURL(url);
        const ratio = img.width / img.height;
        if (img.width < 32 || img.height < 32) {
          toast.error("Logo zu klein (min. 32×32 px)");
          resolve(false);
        } else if (ratio > 6 || ratio < 0.2) {
          toast.error(`Seitenverhältnis ungewöhnlich (${img.width}×${img.height}). Header-Layout könnte brechen.`);
          resolve(true); // warn but allow
        } else {
          resolve(true);
        }
      };
      img.onerror = () => { URL.revokeObjectURL(url); toast.error("Bild konnte nicht gelesen werden"); resolve(false); };
      img.src = url;
    });

  const handleUpload = async (file: File) => {
    if (file.size > 2 * 1024 * 1024) {
      toast.error("Logo darf max. 2 MB groß sein");
      return;
    }
    if (!(await checkDimensions(file))) return;
    setUploading(true);
    try {
      const ext = file.name.split(".").pop()?.toLowerCase() || "png";
      const path = `${orgId}/logo-${Date.now()}.${ext}`;
      const { error } = await supabase.storage.from("branding").upload(path, file, {
        upsert: true,
        contentType: file.type,
      });
      if (error) throw error;
      const { data } = supabase.storage.from("branding").getPublicUrl(path);
      onChange(data.publicUrl);
      toast.success("Logo hochgeladen");
    } catch (e) {
      toast.error((e as Error).message ?? "Upload fehlgeschlagen");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  return (
    <div className="space-y-2">
      {value && (
        <div className="flex items-center gap-3 rounded border p-2">
          <img src={value} alt="Logo" className="h-12 w-12 object-contain rounded bg-muted" />
          <div className="flex-1 text-xs text-muted-foreground truncate">{value}</div>
          <Button variant="ghost" size="sm" onClick={() => onChange(null)}>
            <X className="h-4 w-4" />
          </Button>
        </div>
      )}
      <div className="flex items-center gap-2">
        <Input
          ref={fileRef}
          type="file"
          accept="image/png,image/jpeg,image/svg+xml,image/webp"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) handleUpload(f);
          }}
        />
        <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()} disabled={uploading}>
          {uploading ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Upload className="h-4 w-4 mr-1" />}
          {value ? "Logo ersetzen" : "Logo hochladen"}
        </Button>
        <Input
          value={value ?? ""}
          onChange={(e) => onChange(e.target.value || null)}
          placeholder="oder URL eintragen"
          className="flex-1"
        />
      </div>
    </div>
  );
}
