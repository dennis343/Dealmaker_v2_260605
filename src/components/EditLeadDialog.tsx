import { useState, useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { Pencil } from "lucide-react";
import { SmartPasteField, type ParsedContact } from "@/components/SmartPasteField";

interface Props {
  caseId: string;
  organizationId: string;
  trigger?: React.ReactNode;
}

export function EditLeadDialog({ caseId, organizationId, trigger }: Props) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({
    title: "", first_name: "", last_name: "", email: "", phone: "",
    debt_amount: "", debt_country: "", occasion: "", urgency_level: "",
    free_text: "", stage_id: "", status: "open",
  });
  const [contactId, setContactId] = useState<string | null>(null);

  const { data: deal } = useQuery({
    queryKey: ["edit-lead", caseId],
    enabled: open,
    queryFn: async () => {
      const { data, error } = await supabase.from("deals")
        .select("*, contacts(*)").eq("id", caseId).single();
      if (error) throw error;
      return data;
    },
  });

  const { data: stages } = useQuery({
    queryKey: ["stages-edit", organizationId],
    enabled: open,
    queryFn: async () => {
      const { data } = await supabase.from("pipeline_stages")
        .select("id, name, position").eq("organization_id", organizationId).order("position");
      return data ?? [];
    },
  });

  useEffect(() => {
    if (!deal) return;
    const c: any = (deal as any).contacts ?? {};
    setContactId(c.id ?? null);
    setF({
      title: deal.title ?? "",
      first_name: c.first_name ?? "",
      last_name: c.last_name ?? "",
      email: c.email ?? "",
      phone: c.phone ?? "",
      debt_amount: deal.debt_amount?.toString() ?? "",
      debt_country: deal.debt_country ?? "",
      occasion: deal.occasion ?? "",
      urgency_level: deal.urgency_level ?? "",
      free_text: deal.free_text ?? "",
      stage_id: deal.stage_id ?? "",
      status: deal.status ?? "open",
    });
  }, [deal]);

  const save = useMutation({
    mutationFn: async () => {
      if (contactId) {
        const { error: ec } = await supabase.from("contacts").update({
          first_name: f.first_name || null,
          last_name: f.last_name || null,
          email: f.email || null,
          phone: f.phone || null,
        }).eq("id", contactId);
        if (ec) throw ec;
      }
      const { error } = await supabase.from("deals").update({
        title: f.title || null,
        debt_amount: f.debt_amount ? Number(f.debt_amount) : null,
        debt_country: f.debt_country || null,
        occasion: f.occasion || null,
        urgency_level: (f.urgency_level || null) as any,
        free_text: f.free_text || null,
        stage_id: f.stage_id || null,
        status: f.status as any,
      }).eq("id", caseId);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Lead aktualisiert");
      qc.invalidateQueries({ queryKey: ["lead", caseId] });
      qc.invalidateQueries({ queryKey: ["leads"] });
      qc.invalidateQueries({ queryKey: ["edit-lead", caseId] });
      setOpen(false);
    },
    onError: (e: any) => toast.error(e.message),
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger ?? <Button size="sm" variant="outline"><Pencil className="h-4 w-4 mr-2" />Bearbeiten</Button>}
      </DialogTrigger>
      <DialogContent className="max-w-xl w-[calc(100%-1.5rem)] sm:w-full max-h-[90vh] overflow-y-auto p-4 sm:p-6">
        <DialogHeader><DialogTitle className="font-serif">Lead bearbeiten</DialogTitle></DialogHeader>
        <form
          onSubmit={(e) => { e.preventDefault(); if (!save.isPending) save.mutate(); }}
          className="space-y-3"
        >
        <SmartPasteField onApply={(p: ParsedContact) => setF((prev) => ({
          ...prev,
          first_name: p.first_name || prev.first_name,
          last_name: p.last_name || prev.last_name,
          email: p.email || prev.email,
          phone: p.phone || prev.phone,
          debt_amount: p.debt_amount != null ? String(p.debt_amount) : prev.debt_amount,
          debt_country: p.debt_country || prev.debt_country,
          occasion: p.occasion || prev.occasion,
          urgency_level: p.urgency_level || prev.urgency_level,
          title: p.title || prev.title,
          free_text: p.free_text ? (prev.free_text ? `${prev.free_text}\n\n${p.free_text}` : p.free_text) : prev.free_text,
        }))} hint="Bestehende Felder werden nur ergänzt, nicht überschrieben." />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="sm:col-span-2"><Label htmlFor="el-title">Titel</Label><Input id="el-title" autoFocus value={f.title} onChange={(e) => setF({...f, title: e.target.value})} /></div>
          <div><Label htmlFor="el-first">Vorname</Label><Input id="el-first" name="given-name" autoComplete="given-name" value={f.first_name} onChange={(e) => setF({...f, first_name: e.target.value})} /></div>
          <div><Label htmlFor="el-last">Nachname</Label><Input id="el-last" name="family-name" autoComplete="family-name" value={f.last_name} onChange={(e) => setF({...f, last_name: e.target.value})} /></div>
          <div><Label htmlFor="el-email">E-Mail</Label><Input id="el-email" type="email" name="email" autoComplete="email" value={f.email} onChange={(e) => setF({...f, email: e.target.value})} /></div>
          <div><Label htmlFor="el-phone">Telefon</Label><Input id="el-phone" type="tel" name="tel" autoComplete="tel" value={f.phone} onChange={(e) => setF({...f, phone: e.target.value})} /></div>
          <div><Label htmlFor="el-debt">Schuldenhöhe (€)</Label><Input id="el-debt" type="number" inputMode="decimal" value={f.debt_amount} onChange={(e) => setF({...f, debt_amount: e.target.value})} /></div>
          <div><Label htmlFor="el-country">Land der Schulden</Label><Input id="el-country" name="country" autoComplete="country-name" value={f.debt_country} onChange={(e) => setF({...f, debt_country: e.target.value})} /></div>
          <div className="sm:col-span-2"><Label htmlFor="el-occ">Anliegen</Label><Input id="el-occ" value={f.occasion} onChange={(e) => setF({...f, occasion: e.target.value})} placeholder="Was möchte der Lead erreichen?" /></div>
          <div>
            <Label>Dringlichkeit</Label>
            <Select value={f.urgency_level} onValueChange={(v) => setF({...f, urgency_level: v})}>
              <SelectTrigger><SelectValue placeholder="—" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="low">Niedrig</SelectItem>
                <SelectItem value="medium">Mittel</SelectItem>
                <SelectItem value="high">Hoch</SelectItem>
                <SelectItem value="critical">Kritisch</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Phase</Label>
            <Select value={f.stage_id} onValueChange={(v) => setF({...f, stage_id: v})}>
              <SelectTrigger><SelectValue placeholder="—" /></SelectTrigger>
              <SelectContent>{stages?.map((s: any) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="sm:col-span-2">
            <Label>Status</Label>
            <Select value={f.status} onValueChange={(v) => setF({...f, status: v})}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="open">Offen</SelectItem>
                <SelectItem value="won">Gewonnen</SelectItem>
                <SelectItem value="lost">Verloren</SelectItem>
                <SelectItem value="disqualified">Disqualifiziert</SelectItem>
                <SelectItem value="archived">Archiviert</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="sm:col-span-2"><Label htmlFor="el-note">Notiz zum Lead</Label><Textarea id="el-note" rows={3} value={f.free_text} onChange={(e) => setF({...f, free_text: e.target.value})} /></div>
        </div>
        <DialogFooter className="flex-col-reverse sm:flex-row gap-2 sm:gap-0 mt-4">
          <Button type="button" variant="ghost" onClick={() => setOpen(false)} className="w-full sm:w-auto">Abbrechen</Button>
          <Button type="submit" disabled={save.isPending} className="w-full sm:w-auto">{save.isPending ? "Speichern …" : "Speichern"}</Button>
        </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
