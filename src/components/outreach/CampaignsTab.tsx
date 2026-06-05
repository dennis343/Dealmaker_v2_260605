// Campaigns tab — list + create modal for outreach_campaigns.
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { Plus, Bot, User, Combine, PlayCircle, Pause as PauseIcon, Users } from "lucide-react";
import { toast } from "sonner";
import { CampaignDetailSheet } from "./CampaignDetailSheet";

const MODE_META: Record<string, { label: string; icon: React.ComponentType<any> }> = {
  human: { label: "Menschlicher Anruf", icon: User },
  ai: { label: "KI-Voice-Agent", icon: Bot },
  ai_then_human: { label: "KI vorqualifiziert → Mensch übernimmt", icon: Combine },
};

export function CampaignsTab() {
  const { membership } = useAuth();
  const orgId = membership?.organization_id;
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);

  const { data: campaigns, isLoading } = useQuery({
    queryKey: ["outreach-campaigns", orgId],
    enabled: !!orgId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("outreach_campaigns")
        .select("id,name,description,status,call_mode,created_at,started_at,outreach_campaign_contacts(count)")
        .eq("organization_id", orgId!)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  async function setStatus(id: string, status: string) {
    const patch: any = { status };
    if (status === "active") patch.started_at = new Date().toISOString();
    if (status === "completed") patch.completed_at = new Date().toISOString();
    const { error } = await supabase.from("outreach_campaigns").update(patch).eq("id", id);
    if (error) toast.error(error.message); else { toast.success("Kampagne aktualisiert"); qc.invalidateQueries({ queryKey: ["outreach-campaigns"] }); }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">
          Kampagnen kombinieren menschliche Anrufe und KI-Voice-Agenten. Status: Entwurf → aktiv → pausiert → abgeschlossen.
        </p>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button size="sm"><Plus className="h-4 w-4 mr-1" /> Neue Kampagne</Button>
          </DialogTrigger>
          <CreateCampaignDialog onClose={() => { setOpen(false); qc.invalidateQueries({ queryKey: ["outreach-campaigns"] }); }} />
        </Dialog>
      </div>

      {isLoading && <Card className="p-10 text-center text-muted-foreground">Lade …</Card>}
      {!isLoading && !campaigns?.length && (
        <Card className="p-10 text-center text-muted-foreground">
          Noch keine Kampagnen. Lege oben deine erste an.
        </Card>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {campaigns?.map((c: any) => {
          const meta = MODE_META[c.call_mode] ?? MODE_META.human;
          const Icon = meta.icon;
          const count = c.outreach_campaign_contacts?.[0]?.count ?? 0;
          return (
            <Card key={c.id} className="p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="font-medium truncate">{c.name}</h3>
                  {c.description && <p className="text-xs text-muted-foreground line-clamp-2">{c.description}</p>}
                </div>
                <Badge variant={c.status === "active" ? "default" : c.status === "paused" ? "secondary" : "outline"} className="shrink-0">
                  {c.status}
                </Badge>
              </div>
              <div className="flex items-center gap-3 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1"><Icon className="h-3.5 w-3.5" />{meta.label}</span>
                <span>· {count} Kontakte</span>
              </div>
              <div className="flex items-center gap-2 pt-1 flex-wrap">
                <Button size="sm" variant="secondary" onClick={() => setDetailId(c.id)}>
                  <Users className="h-4 w-4 mr-1" /> Kontakte ({count})
                </Button>
                {c.status === "draft" && <Button size="sm" variant="outline" onClick={() => setStatus(c.id, "active")}><PlayCircle className="h-4 w-4 mr-1" /> Starten</Button>}
                {c.status === "active" && <Button size="sm" variant="outline" onClick={() => setStatus(c.id, "paused")}><PauseIcon className="h-4 w-4 mr-1" /> Pause</Button>}
                {c.status === "paused" && <Button size="sm" variant="outline" onClick={() => setStatus(c.id, "active")}><PlayCircle className="h-4 w-4 mr-1" /> Fortsetzen</Button>}
                {c.status !== "completed" && <Button size="sm" variant="ghost" onClick={() => setStatus(c.id, "completed")}>Abschließen</Button>}
              </div>
            </Card>
          );
        })}
      </div>

      <CampaignDetailSheet
        campaignId={detailId}
        open={!!detailId}
        onOpenChange={(o) => { if (!o) setDetailId(null); }}
      />
    </div>
  );
}

function CreateCampaignDialog({ onClose }: { onClose: () => void }) {
  const { membership } = useAuth();
  const orgId = membership?.organization_id;
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [callMode, setCallMode] = useState<"human" | "ai" | "ai_then_human">("human");
  const [retryMax, setRetryMax] = useState(3);
  const [retryDelayHours, setRetryDelayHours] = useState(24);
  const [saving, setSaving] = useState(false);

  const { data: agents } = useQuery({
    queryKey: ["fonio-agents", orgId],
    enabled: !!orgId,
    queryFn: async () => (await supabase.from("fonio_agent_configs").select("id,fonio_agent_id,phone_number").eq("organization_id", orgId!)).data ?? [],
  });
  const { data: scripts } = useQuery({
    queryKey: ["call-scripts", orgId],
    enabled: !!orgId,
    queryFn: async () => (await supabase.from("call_scripts").select("id,name").eq("organization_id", orgId!).eq("is_active", true)).data ?? [],
  });

  const [agentId, setAgentId] = useState<string>("__none__");
  const [scriptId, setScriptId] = useState<string>("__none__");

  async function save() {
    if (!orgId || !name.trim()) return;
    setSaving(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      const { error } = await supabase.from("outreach_campaigns").insert({
        organization_id: orgId, name: name.trim(), description: description || null,
        call_mode: callMode,
        fonio_agent_id: agentId !== "__none__" ? agentId : null,
        call_script_id: scriptId !== "__none__" ? scriptId : null,
        retry_max: retryMax, retry_delay_hours: retryDelayHours,
        created_by: user?.id ?? null,
      });
      if (error) throw error;
      toast.success("Kampagne erstellt");
      onClose();
    } catch (e: any) {
      toast.error(e?.message ?? "Erstellen fehlgeschlagen");
    } finally {
      setSaving(false);
    }
  }

  return (
    <DialogContent className="max-w-lg">
      <DialogHeader><DialogTitle>Neue Outreach-Kampagne</DialogTitle></DialogHeader>
      <div className="space-y-3">
        <div>
          <Label className="text-xs">Name</Label>
          <Input value={name} onChange={e => setName(e.target.value)} placeholder="z.B. Reaktivierung Q2" />
        </div>
        <div>
          <Label className="text-xs">Beschreibung (optional)</Label>
          <Textarea value={description} onChange={e => setDescription(e.target.value)} rows={2} />
        </div>
        <div>
          <Label className="text-xs">Call-Modus</Label>
          <Select value={callMode} onValueChange={(v: any) => setCallMode(v)}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="human">Menschlicher Anruf</SelectItem>
              <SelectItem value="ai">KI-Voice-Agent</SelectItem>
              <SelectItem value="ai_then_human">KI vorqualifiziert → Mensch übernimmt</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {(callMode === "ai" || callMode === "ai_then_human") && (
          <div>
            <Label className="text-xs">KI-Voice-Agent</Label>
            <Select value={agentId} onValueChange={setAgentId}>
              <SelectTrigger><SelectValue placeholder="(optional)" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="__none__">— keiner —</SelectItem>
                {agents?.map((a: any) => (
                  <SelectItem key={a.id} value={a.id}>{a.fonio_agent_id ?? a.phone_number ?? a.id.slice(0,8)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
        <div>
          <Label className="text-xs">Skript (optional)</Label>
          <Select value={scriptId} onValueChange={setScriptId}>
            <SelectTrigger><SelectValue placeholder="(optional)" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="__none__">— keines —</SelectItem>
              {scripts?.map((s: any) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label className="text-xs">Max. Versuche</Label>
            <Input type="number" min={1} max={10} value={retryMax} onChange={e => setRetryMax(Number(e.target.value) || 3)} />
          </div>
          <div>
            <Label className="text-xs">Retry nach (Std.)</Label>
            <Input type="number" min={1} max={168} value={retryDelayHours} onChange={e => setRetryDelayHours(Number(e.target.value) || 24)} />
          </div>
        </div>
      </div>
      <DialogFooter>
        <Button variant="ghost" onClick={onClose} disabled={saving}>Abbrechen</Button>
        <Button onClick={save} disabled={saving || !name.trim()}>Erstellen</Button>
      </DialogFooter>
    </DialogContent>
  );
}
