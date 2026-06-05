import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Inbox, Loader2, Check, X, Sparkles, User as UserIcon } from "lucide-react";
import { toast } from "sonner";

type Suggestion = {
  id: string;
  organization_id: string;
  session_id: string | null;
  suggested_by_type: "rep" | "ai";
  objection_phrase: string | null;
  objection_type: string | null;
  trigger_phrases: string[];
  responses: string[];
  context_excerpt: string | null;
  status: "pending" | "approved" | "rejected";
  created_at: string;
};

type Playbook = { id: string; name: string };

export function SuggestionsQueueTab() {
  const { membership, hasPermission } = useAuth();
  const orgId = membership?.organization_id;
  const canApprove = hasPermission("approve_knowledge_suggestions");
  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState<Suggestion[]>([]);
  const [playbooks, setPlaybooks] = useState<Playbook[]>([]);
  const [reviewing, setReviewing] = useState<Suggestion | null>(null);

  const load = async () => {
    if (!orgId) return;
    setLoading(true);
    const [sgRes, pbRes] = await Promise.all([
      supabase.from("knowledge_suggestions").select("*").eq("organization_id", orgId)
        .order("created_at", { ascending: false }).limit(200),
      supabase.from("playbooks").select("id, name").eq("organization_id", orgId).order("name"),
    ]);
    if (sgRes.error) toast.error(sgRes.error.message);
    setItems(((sgRes.data ?? []) as any[]).map((s) => ({
      ...s,
      responses: Array.isArray(s.responses) ? s.responses : [],
      trigger_phrases: s.trigger_phrases ?? [],
    })));
    setPlaybooks((pbRes.data ?? []) as Playbook[]);
    setLoading(false);
  };

  useEffect(() => { load(); /* eslint-disable-next-line */ }, [orgId]);

  const pending = items.filter((i) => i.status === "pending");
  const reviewed = items.filter((i) => i.status !== "pending").slice(0, 20);

  return (
    <div className="space-y-4">
      <Card className="p-4 space-y-3">
        <div className="flex items-center gap-2 text-sm font-medium">
          <Inbox className="h-4 w-4 text-primary" /> Offene Vorschläge ({pending.length})
        </div>
        {loading ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Lade …
          </div>
        ) : pending.length === 0 ? (
          <p className="text-sm text-muted-foreground">Keine offenen Vorschläge.</p>
        ) : (
          <div className="space-y-2">
            {pending.map((s) => (
              <SuggestionCard key={s.id} item={s} canApprove={canApprove} onReview={() => setReviewing(s)} />
            ))}
          </div>
        )}
      </Card>

      {reviewed.length > 0 && (
        <Card className="p-4 space-y-2">
          <div className="text-sm font-medium">Verlauf (letzte 20)</div>
          <div className="space-y-1.5">
            {reviewed.map((s) => (
              <div key={s.id} className="flex items-center gap-2 text-xs">
                <Badge
                  variant={s.status === "approved" ? "default" : "destructive"}
                  className="text-[9px]"
                >
                  {s.status}
                </Badge>
                <span className="text-muted-foreground">{new Date(s.created_at).toLocaleDateString("de-DE")}</span>
                <span className="truncate">{s.objection_phrase ?? s.trigger_phrases[0] ?? "—"}</span>
              </div>
            ))}
          </div>
        </Card>
      )}

      {reviewing && (
        <ReviewDialog
          open={!!reviewing}
          onOpenChange={(o) => !o && setReviewing(null)}
          item={reviewing}
          orgId={orgId ?? null}
          playbooks={playbooks}
          canApprove={canApprove}
          onDone={() => { setReviewing(null); load(); }}
        />
      )}
    </div>
  );
}

function SuggestionCard({ item, canApprove, onReview }: { item: Suggestion; canApprove: boolean; onReview: () => void }) {
  return (
    <div className="border rounded p-3 space-y-2">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <Badge variant="outline" className="text-[10px] gap-1">
            {item.suggested_by_type === "ai" ? <Sparkles className="h-3 w-3" /> : <UserIcon className="h-3 w-3" />}
            {item.suggested_by_type === "ai" ? "KI-Vorschlag" : "Vertriebler"}
          </Badge>
          {item.objection_type && (
            <Badge style={{ backgroundColor: "#DC2626", color: "white" }} className="text-[10px] uppercase">
              {item.objection_type}
            </Badge>
          )}
          <span className="text-[10px] text-muted-foreground">{new Date(item.created_at).toLocaleString("de-DE")}</span>
        </div>
        {canApprove && <Button size="sm" onClick={onReview}>Prüfen</Button>}
      </div>
      {item.objection_phrase && <div className="text-sm font-medium">„{item.objection_phrase}"</div>}
      {item.context_excerpt && (
        <div className="text-xs text-muted-foreground italic border-l-2 border-muted-foreground/30 pl-2">
          {item.context_excerpt}
        </div>
      )}
      {item.responses.length > 0 && (
        <ol className="list-decimal pl-5 text-sm space-y-0.5">
          {item.responses.map((r, i) => <li key={i}>{r}</li>)}
        </ol>
      )}
    </div>
  );
}

const OBJECTION_TYPES = ["preis", "timing", "bedarf", "vertrauen", "wettbewerb", "intern", "sonstiges"];

function ReviewDialog({
  open, onOpenChange, item, orgId, playbooks, canApprove, onDone,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  item: Suggestion;
  orgId: string | null;
  playbooks: Playbook[];
  canApprove: boolean;
  onDone: () => void;
}) {
  const [targetPb, setTargetPb] = useState<string>(playbooks[0]?.id ?? "");
  const [type, setType] = useState<string>(item.objection_type ?? "sonstiges");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  const approve = async () => {
    if (!orgId || !targetPb) { toast.error("Playbook wählen"); return; }
    if (item.responses.length === 0 || item.trigger_phrases.length === 0) {
      toast.error("Vorschlag unvollständig");
      return;
    }
    setBusy(true);
    const { error: insErr } = await supabase.from("playbook_entries").insert({
      organization_id: orgId,
      playbook_id: targetPb,
      objection_type: type,
      trigger_phrases: item.trigger_phrases,
      responses: item.responses,
      status: "active",
    });
    if (insErr) { toast.error(insErr.message); setBusy(false); return; }
    const { error: updErr } = await supabase.from("knowledge_suggestions")
      .update({ status: "approved", reviewed_at: new Date().toISOString(), target_playbook_id: targetPb })
      .eq("id", item.id);
    if (updErr) toast.error(updErr.message);
    else toast.success("Genehmigt");
    setBusy(false);
    onDone();
  };

  const reject = async () => {
    setBusy(true);
    const { error } = await supabase.from("knowledge_suggestions")
      .update({ status: "rejected", reviewed_at: new Date().toISOString(), rejection_reason: reason.trim() || null })
      .eq("id", item.id);
    if (error) toast.error(error.message); else toast.success("Abgelehnt");
    setBusy(false);
    onDone();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader><DialogTitle>Vorschlag prüfen</DialogTitle></DialogHeader>
        <div className="space-y-3">
          {item.objection_phrase && <div className="text-sm font-medium">„{item.objection_phrase}"</div>}
          {item.context_excerpt && (
            <div className="text-xs text-muted-foreground italic border-l-2 pl-2">{item.context_excerpt}</div>
          )}
          <div>
            <Label>Trigger-Phrasen</Label>
            <div className="flex flex-wrap gap-1 mt-1">
              {item.trigger_phrases.map((t, i) => <Badge key={i} variant="outline" className="text-[10px]">„{t}"</Badge>)}
            </div>
          </div>
          <div>
            <Label>Antworten</Label>
            <ol className="list-decimal pl-5 text-sm">
              {item.responses.map((r, i) => <li key={i}>{r}</li>)}
            </ol>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Typ</Label>
              <Select value={type} onValueChange={setType}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {OBJECTION_TYPES.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Ziel-Playbook</Label>
              <Select value={targetPb} onValueChange={setTargetPb}>
                <SelectTrigger><SelectValue placeholder="Wählen…" /></SelectTrigger>
                <SelectContent>
                  {playbooks.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div>
            <Label>Ablehnungsgrund (optional)</Label>
            <Textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} />
          </div>
        </div>
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={reject} disabled={busy || !canApprove}>
            <X className="h-4 w-4 mr-1" /> Ablehnen
          </Button>
          <Button onClick={approve} disabled={busy || !canApprove || !targetPb}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <Check className="h-4 w-4 mr-1" />}
            Genehmigen
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
