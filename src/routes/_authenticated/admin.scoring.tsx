import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter,
} from "@/components/ui/dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { Plus, RefreshCw, Trash2, Pencil } from "lucide-react";

export const Route = createFileRoute("/_authenticated/admin/scoring")({ component: ScoringAdmin });

const FIELDS = [
  { key: "debt_amount", label: "Schuldenbetrag (€)", numeric: true },
  { key: "debt_country", label: "Schulden-Land (DE/AT/CH)" },
  { key: "occasion", label: "Anlass (Text)" },
  { key: "urgency_level", label: "Dringlichkeit (low/medium/high/critical)" },
  { key: "free_text_present", label: "Freitext vorhanden", bool: true },
  { key: "call_attempt_count", label: "Anrufversuche", numeric: true },
  { key: "reached_count", label: "Erreicht", numeric: true },
  { key: "appointment_count", label: "Termine", numeric: true },
  { key: "no_show_count", label: "No-Shows", numeric: true },
  { key: "has_phone", label: "Telefon vorhanden", bool: true },
  { key: "has_email", label: "E-Mail vorhanden", bool: true },
  { key: "country", label: "Kontakt-Land" },
  { key: "utm_source", label: "UTM Source" },
  { key: "utm_campaign", label: "UTM Campaign" },
];

const OPS = [
  { v: "eq", l: "= gleich" }, { v: "neq", l: "≠ ungleich" },
  { v: "gt", l: "> größer" }, { v: "gte", l: "≥ größer/gleich" },
  { v: "lt", l: "< kleiner" }, { v: "lte", l: "≤ kleiner/gleich" },
  { v: "contains", l: "enthält" }, { v: "in", l: "in Liste" },
  { v: "is_true", l: "= wahr" }, { v: "is_false", l: "= falsch" },
];

function ScoringAdmin() {
  const { membership } = useAuth();
  const orgId = membership?.organization_id;
  const qc = useQueryClient();

  const { data: profiles } = useQuery({
    queryKey: ["scoring_profiles", orgId],
    enabled: !!orgId,
    queryFn: async () => {
      const { data, error } = await supabase.from("scoring_profiles")
        .select("*").eq("organization_id", orgId!).order("created_at");
      if (error) throw error;
      return data ?? [];
    },
  });

  const [activeProfile, setActiveProfile] = useState<string | null>(null);
  const profileId = activeProfile ?? profiles?.[0]?.id ?? null;

  const { data: rules } = useQuery({
    queryKey: ["scoring_rules", profileId],
    enabled: !!profileId,
    queryFn: async () => {
      const { data, error } = await supabase.from("scoring_rules")
        .select("*").eq("scoring_profile_id", profileId!)
        .order("priority", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  const recalcAll = useMutation({
    mutationFn: async () => {
      if (!orgId) throw new Error("Keine Organisation");
      const { data, error } = await supabase.rpc("recalculate_org_lead_scores" as any, { _org_id: orgId });
      if (error) throw error;
      return Number(data ?? 0);
    },
    onSuccess: (n) => toast.success(`${n} Leads neu bewertet`),
    onError: (e: any) => toast.error(e.message),
  });

  const toggleRule = useMutation({
    mutationFn: async ({ id, is_active }: { id: string; is_active: boolean }) => {
      const { error } = await supabase.from("scoring_rules").update({ is_active }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["scoring_rules", profileId] }),
  });

  const deleteRule = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("scoring_rules").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["scoring_rules", profileId] }); toast.success("Regel gelöscht"); },
    onError: (e: any) => toast.error(e.message),
  });

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 className="font-serif text-2xl">Lead Scoring</h2>
          <p className="text-sm text-muted-foreground">Regelbasiertes Scoring. Trigger berechnet automatisch bei Änderungen.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" disabled={!orgId || recalcAll.isPending} onClick={() => recalcAll.mutate()}>
            <RefreshCw className="h-4 w-4 mr-2" />
            {recalcAll.isPending ? "Läuft …" : "Alle neu bewerten"}
          </Button>
          {profileId && orgId && <RuleDialog profileId={profileId} orgId={orgId} />}
        </div>
      </div>

      <Card className="p-4">
        <Label className="text-xs text-muted-foreground">Aktives Profil</Label>
        <Select value={profileId ?? ""} onValueChange={setActiveProfile}>
          <SelectTrigger className="mt-1 max-w-md"><SelectValue placeholder="Profil wählen" /></SelectTrigger>
          <SelectContent>
            {profiles?.map((p: any) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
          </SelectContent>
        </Select>
      </Card>

      <Card className="overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-muted/40 text-xs uppercase">
            <tr>
              <th className="text-left px-3 py-2 font-medium">Regel</th>
              <th className="text-left px-3 py-2 font-medium">Feld</th>
              <th className="text-left px-3 py-2 font-medium">Op</th>
              <th className="text-left px-3 py-2 font-medium">Wert</th>
              <th className="text-right px-3 py-2 font-medium">Punkte</th>
              <th className="px-3 py-2 font-medium w-16">Aktiv</th>
              <th className="w-10" />
            </tr>
          </thead>
          <tbody>
            {(rules ?? []).map((r: any) => (
              <tr key={r.id} className="border-t">
                <td className="px-3 py-2">{r.name}{r.description && <div className="text-xs text-muted-foreground">{r.description}</div>}</td>
                <td className="px-3 py-2 font-mono text-xs">{r.field_name}</td>
                <td className="px-3 py-2 font-mono text-xs">{r.operator}</td>
                <td className="px-3 py-2 font-mono text-xs">{JSON.stringify(r.value)}</td>
                <td className="px-3 py-2 text-right">
                  <Badge variant={r.points >= 0 ? "default" : "destructive"}>{r.points > 0 ? "+" : ""}{r.points}</Badge>
                </td>
                <td className="px-3 py-2 text-center">
                  <Switch checked={r.is_active} onCheckedChange={(v) => toggleRule.mutate({ id: r.id, is_active: v })} />
                </td>
                <td className="px-3 py-2">
                  <div className="flex items-center justify-end gap-1">
                    {profileId && orgId && (
                      <RuleDialog
                        profileId={profileId}
                        orgId={orgId}
                        rule={r}
                        trigger={<Button variant="ghost" size="icon"><Pencil className="h-4 w-4" /></Button>}
                      />
                    )}
                    <Button variant="ghost" size="icon" onClick={() => { if (confirm("Regel löschen?")) deleteRule.mutate(r.id); }}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
            {!rules?.length && <tr><td colSpan={7} className="px-3 py-8 text-center text-muted-foreground">Keine Regeln. Lege eine an.</td></tr>}
          </tbody>
        </table>
      </Card>

      <p className="text-xs text-muted-foreground">
        Schwellen: ≥ 80 = critical · ≥ 50 = hot · ≥ 25 = warm · sonst cold. Punkte werden summiert; negative Werte ziehen ab.
      </p>
    </div>
  );
}

function RuleDialog({ profileId, orgId, rule, trigger }: { profileId: string; orgId: string; rule?: any; trigger?: React.ReactNode }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const editing = !!rule;
  const [name, setName] = useState(rule?.name ?? "");
  const [description, setDescription] = useState(rule?.description ?? "");
  const [field, setField] = useState(rule?.field_name ?? "debt_amount");
  const [op, setOp] = useState(rule?.operator ?? "gte");
  const [value, setValue] = useState(rule ? (typeof rule.value === "string" ? rule.value : JSON.stringify(rule.value)) : "");
  const [points, setPoints] = useState(rule?.points?.toString() ?? "10");
  const [priority, setPriority] = useState(rule?.priority?.toString() ?? "50");

  const reset = () => {
    if (editing && rule) {
      setName(rule.name ?? ""); setDescription(rule.description ?? "");
      setField(rule.field_name); setOp(rule.operator);
      setValue(typeof rule.value === "string" ? rule.value : JSON.stringify(rule.value));
      setPoints(rule.points?.toString() ?? "0"); setPriority(rule.priority?.toString() ?? "0");
    } else {
      setName(""); setDescription(""); setValue("");
    }
  };

  const save = useMutation({
    mutationFn: async () => {
      let parsed: any;
      try { parsed = JSON.parse(value); }
      catch {
        parsed = isNaN(Number(value)) ? value : Number(value);
      }
      const payload = {
        organization_id: orgId,
        scoring_profile_id: profileId,
        name, description: description || null,
        field_name: field, operator: op,
        value: typeof parsed === "string" ? JSON.stringify(parsed) as any : parsed,
        points: parseInt(points, 10) || 0,
        priority: parseInt(priority, 10) || 0,
      };
      if (editing) {
        const { error } = await supabase.from("scoring_rules").update(payload).eq("id", rule.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("scoring_rules").insert({ ...payload, is_active: true });
        if (error) throw error;
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["scoring_rules", profileId] });
      toast.success(editing ? "Regel aktualisiert" : "Regel angelegt");
      setOpen(false);
      if (!editing) reset();
    },
    onError: (e: any) => toast.error(e.message),
  });

  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (o) reset(); }}>
      <DialogTrigger asChild>
        {trigger ?? <Button size="sm"><Plus className="h-4 w-4 mr-1" /> Regel</Button>}
      </DialogTrigger>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>{editing ? "Scoring-Regel bearbeiten" : "Neue Scoring-Regel"}</DialogTitle></DialogHeader>
        <div className="space-y-3 py-2">
          <div><Label>Name</Label><Input value={name} onChange={(e) => setName(e.target.value)} /></div>
          <div><Label>Beschreibung</Label><Textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Feld</Label>
              <Select value={field} onValueChange={setField}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{FIELDS.map((f) => <SelectItem key={f.key} value={f.key}>{f.label}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div>
              <Label>Operator</Label>
              <Select value={op} onValueChange={setOp}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{OPS.map((o) => <SelectItem key={o.v} value={o.v}>{o.l}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          </div>
          <div>
            <Label>Wert (JSON oder Zahl/Text)</Label>
            <Input value={value} onChange={(e) => setValue(e.target.value)} placeholder='z. B. 5000  oder  "DE"  oder  ["DE","AT"]' />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><Label>Punkte (negative erlaubt)</Label><Input type="number" value={points} onChange={(e) => setPoints(e.target.value)} /></div>
            <div><Label>Priorität</Label><Input type="number" value={priority} onChange={(e) => setPriority(e.target.value)} /></div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Abbrechen</Button>
          <Button onClick={() => save.mutate()} disabled={!name || save.isPending}>Speichern</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
