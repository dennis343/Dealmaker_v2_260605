import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "@/components/ui/dialog";
import { useState } from "react";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";

export const Route = createFileRoute("/_authenticated/admin/fields")({ component: AdminFields });

const TYPES = [
  { v: "text", l: "Text (kurz)" },
  { v: "textarea", l: "Text (lang)" },
  { v: "number", l: "Zahl" },
  { v: "currency", l: "Währung (€)" },
  { v: "date", l: "Datum" },
  { v: "datetime", l: "Datum + Zeit" },
  { v: "boolean", l: "Ja/Nein" },
  { v: "select", l: "Auswahl (eine)" },
  { v: "multi_select", l: "Auswahl (mehrere)" },
  { v: "email", l: "E-Mail" },
  { v: "phone", l: "Telefon" },
  { v: "url", l: "URL" },
];

function AdminFields() {
  const { membership, hasPermission } = useAuth();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);

  const { data: fields } = useQuery({
    queryKey: ["cfd-admin", membership?.organization_id],
    enabled: !!membership,
    queryFn: async () => {
      const { data } = await supabase.from("custom_field_definitions")
        .select("*").eq("organization_id", membership!.organization_id)
        .order("entity").order("position");
      return data ?? [];
    },
  });

  const create = useMutation({
    mutationFn: async (f: any) => {
      const { error } = await supabase.from("custom_field_definitions").insert({
        organization_id: membership!.organization_id,
        entity: f.entity, field_key: f.field_key, label: f.label,
        field_type: f.field_type,
        options: f.options.split(",").map((s: string) => s.trim()).filter(Boolean),
        description: f.description || null,
        is_required: f.is_required, position: Number(f.position) || 0,
      });
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Feld angelegt"); qc.invalidateQueries({ queryKey: ["cfd-admin"] }); setOpen(false); },
    onError: (e: any) => toast.error(e.message),
  });

  const toggle = useMutation({
    mutationFn: async ({ id, is_active }: any) => {
      const { error } = await supabase.from("custom_field_definitions").update({ is_active }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["cfd-admin"] }),
  });
  const del = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("custom_field_definitions").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Feld gelöscht"); qc.invalidateQueries({ queryKey: ["cfd-admin"] }); },
    onError: (e: any) => toast.error(e.message),
  });

  if (!hasPermission("manage_system_settings")) return <Card className="p-6"><p className="text-sm">Keine Berechtigung.</p></Card>;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-serif text-xl">Benutzerdefinierte Felder</h2>
          <p className="text-xs text-muted-foreground mt-1">Standard-CRM-Felder werden automatisch angelegt. Lege weitere Felder für Leads/Fälle an.</p>
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild><Button><Plus className="h-4 w-4 mr-2" />Neues Feld</Button></DialogTrigger>
          <NewFieldDialog onSubmit={(f) => create.mutate(f)} busy={create.isPending} />
        </Dialog>
      </div>
      <Card>
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-xs uppercase text-muted-foreground"><tr>
            <th className="text-left p-3">Label</th>
            <th className="text-left p-3">Schlüssel</th>
            <th className="text-left p-3">Typ</th>
            <th className="text-left p-3">Optionen</th>
            <th className="text-center p-3">Aktiv</th>
            <th className="text-right p-3"></th>
          </tr></thead>
          <tbody>
            {fields?.map((f: any) => (
              <tr key={f.id} className="border-t">
                <td className="p-3 font-medium">{f.label}{f.is_required && <Badge variant="outline" className="ml-2 text-[10px]">Pflicht</Badge>}</td>
                <td className="p-3 font-mono text-xs text-muted-foreground">{f.field_key}</td>
                <td className="p-3"><Badge variant="secondary" className="text-xs">{f.field_type}</Badge></td>
                <td className="p-3 text-xs text-muted-foreground">{Array.isArray(f.options) ? f.options.join(", ") : "—"}</td>
                <td className="p-3 text-center"><Switch checked={f.is_active} onCheckedChange={(v) => toggle.mutate({ id: f.id, is_active: v })} /></td>
                <td className="p-3 text-right">
                  <Button size="sm" variant="ghost" onClick={() => { if (confirm(`„${f.label}" und alle Werte löschen?`)) del.mutate(f.id); }}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </td>
              </tr>
            ))}
            {!fields?.length && <tr><td colSpan={6} className="p-8 text-center text-muted-foreground text-sm">Noch keine Felder.</td></tr>}
          </tbody>
        </table>
      </Card>
    </div>
  );
}

function NewFieldDialog({ onSubmit, busy }: { onSubmit: (f: any) => void; busy: boolean }) {
  const [f, setF] = useState({
    entity: "deal", field_key: "", label: "", field_type: "text",
    options: "", description: "", is_required: false, position: 999,
  });
  const needsOptions = f.field_type === "select" || f.field_type === "multi_select";
  return (
    <DialogContent className="max-w-lg">
      <DialogHeader><DialogTitle>Neues Feld anlegen</DialogTitle></DialogHeader>
      <div className="grid grid-cols-2 gap-3">
        <div className="col-span-2">
          <Label>Label</Label>
          <Input value={f.label} onChange={(e) => setF({...f, label: e.target.value, field_key: f.field_key || e.target.value.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "")})} />
        </div>
        <div><Label>Schlüssel</Label><Input value={f.field_key} onChange={(e) => setF({...f, field_key: e.target.value})} placeholder="z.B. industry" /></div>
        <div>
          <Label>Typ</Label>
          <Select value={f.field_type} onValueChange={(v) => setF({...f, field_type: v})}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>{TYPES.map((t) => <SelectItem key={t.v} value={t.v}>{t.l}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        {needsOptions && (
          <div className="col-span-2">
            <Label>Optionen (kommagetrennt)</Label>
            <Input value={f.options} onChange={(e) => setF({...f, options: e.target.value})} placeholder="Option A, Option B, Option C" />
          </div>
        )}
        <div className="col-span-2">
          <Label>Beschreibung (optional)</Label>
          <Input value={f.description} onChange={(e) => setF({...f, description: e.target.value})} />
        </div>
        <div><Label>Position</Label><Input type="number" value={f.position} onChange={(e) => setF({...f, position: Number(e.target.value)})} /></div>
        <div className="flex items-end gap-2 pb-2">
          <Switch checked={f.is_required} onCheckedChange={(v) => setF({...f, is_required: v})} />
          <Label>Pflichtfeld</Label>
        </div>
      </div>
      <DialogFooter>
        <Button onClick={() => onSubmit(f)} disabled={busy || !f.label || !f.field_key}>{busy ? "Anlegen …" : "Anlegen"}</Button>
      </DialogFooter>
    </DialogContent>
  );
}
