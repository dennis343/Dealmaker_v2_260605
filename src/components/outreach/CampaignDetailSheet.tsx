// Campaign detail sheet — contacts list + bulk-add from pipeline.
// Opens from CampaignsTab when a campaign card is clicked.
import { useState, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { Plus, Search, Trash2, UserPlus, Phone, Calendar, Users, PhoneCall } from "lucide-react";
import { toast } from "sonner";
import { Link, useNavigate } from "@tanstack/react-router";
import { setDialerQueue } from "@/lib/dialer-queue";

const STATUS_VARIANT: Record<string, "default" | "secondary" | "outline" | "destructive"> = {
  pending: "outline",
  calling: "default",
  reached: "default",
  not_reached: "secondary",
  done: "secondary",
  skipped: "destructive",
};

export function CampaignDetailSheet({
  campaignId, open, onOpenChange,
}: {
  campaignId: string | null;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const { membership } = useAuth();
  const orgId = membership?.organization_id;
  const qc = useQueryClient();
  const nav = useNavigate();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [bulkSel, setBulkSel] = useState<Set<string>>(new Set());

  const { data: campaign } = useQuery({
    queryKey: ["campaign", campaignId],
    enabled: !!campaignId,
    queryFn: async () => (await supabase.from("outreach_campaigns")
      .select("id, name, description, status, call_mode, retry_max, retry_delay_hours, organization_id")
      .eq("id", campaignId!).maybeSingle()).data,
  });

  const { data: contacts, isLoading } = useQuery({
    queryKey: ["campaign-contacts", campaignId],
    enabled: !!campaignId,
    queryFn: async () => {
      const { data } = await supabase.from("outreach_campaign_contacts")
        .select(`
          id, status, attempts, next_attempt_at, last_attempt_at, outcome,
          deal_id, assigned_to,
          deals:deal_id (
            id, title, debt_amount, lead_score_label,
            contact:contact_id ( first_name, last_name, phone, email )
          ),
          assignee:assigned_to ( email, full_name )
        `)
        .eq("campaign_id", campaignId!)
        .order("added_at", { ascending: false });
      return data ?? [];
    },
  });

  function toggleSel(id: string) {
    setBulkSel(prev => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n; });
  }
  function selectAll() {
    setBulkSel(prev => prev.size === (contacts?.length ?? 0) ? new Set() : new Set((contacts ?? []).map((c: any) => c.id)));
  }

  async function bulkRemove() {
    if (bulkSel.size === 0) return;
    if (!confirm(`${bulkSel.size} Kontakt(e) aus der Kampagne entfernen?`)) return;
    const { error } = await supabase.from("outreach_campaign_contacts").delete().in("id", Array.from(bulkSel));
    if (error) toast.error(error.message);
    else { toast.success(`${bulkSel.size} entfernt`); setBulkSel(new Set()); qc.invalidateQueries({ queryKey: ["campaign-contacts", campaignId] }); }
  }
  async function bulkSetStatus(status: "pending" | "skipped") {
    if (bulkSel.size === 0) return;
    const patch = status === "pending"
      ? { status, next_attempt_at: null }
      : { status };
    const { error } = await supabase.from("outreach_campaign_contacts").update(patch).in("id", Array.from(bulkSel));
    if (error) toast.error(error.message);
    else { toast.success(`${bulkSel.size} aktualisiert`); setBulkSel(new Set()); qc.invalidateQueries({ queryKey: ["campaign-contacts", campaignId] }); }
  }

  async function removeContact(id: string) {
    if (!confirm("Diesen Kontakt aus der Kampagne entfernen?")) return;
    const { error } = await supabase.from("outreach_campaign_contacts").delete().eq("id", id);
    if (error) toast.error(error.message);
    else { toast.success("Entfernt"); qc.invalidateQueries({ queryKey: ["campaign-contacts", campaignId] }); }
  }

  const counts = useMemo(() => {
    const c = { total: contacts?.length ?? 0, pending: 0, reached: 0, done: 0 };
    for (const r of contacts ?? []) {
      if (r.status === "pending") c.pending += 1;
      if (r.status === "reached") c.reached += 1;
      if (r.status === "done") c.done += 1;
    }
    return c;
  }, [contacts]);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full sm:max-w-2xl overflow-y-auto">
        <SheetHeader>
          <SheetTitle className="flex items-center gap-2 text-base sm:text-lg">
            <Users className="h-5 w-5" />
            <span className="truncate">{campaign?.name ?? "Kampagne"}</span>
          </SheetTitle>
        </SheetHeader>

        <div className="space-y-4 mt-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
            <Card className="p-2"><div className="text-xs text-muted-foreground">Gesamt</div><div className="text-xl font-mono">{counts.total}</div></Card>
            <Card className="p-2"><div className="text-xs text-muted-foreground">Offen</div><div className="text-xl font-mono">{counts.pending}</div></Card>
            <Card className="p-2"><div className="text-xs text-muted-foreground">Erreicht</div><div className="text-xl font-mono">{counts.reached}</div></Card>
            <Card className="p-2"><div className="text-xs text-muted-foreground">Fertig</div><div className="text-xl font-mono">{counts.done}</div></Card>
          </div>

          <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-2">
            <p className="text-sm text-muted-foreground">{counts.total} Kontakte</p>
            <div className="flex items-center gap-2 flex-wrap">
              <Button
                size="sm"
                variant="outline"
                className="flex-1 sm:flex-none"
                disabled={!contacts?.length}
                onClick={() => {
                  const callable = (contacts ?? []).filter((c: any) => c.deals?.contact?.phone && c.status !== "done" && c.status !== "skipped");
                  if (!callable.length) { toast.info("Keine anrufbaren Kontakte"); return; }
                  const meta: Record<string, { contactRowId: string; campaignId: string }> = {};
                  for (const c of callable) meta[c.deal_id] = { contactRowId: c.id, campaignId: campaignId! };
                  setDialerQueue({
                    source: `Kampagne: ${campaign?.name ?? ""}`,
                    ids: callable.map((c: any) => c.deal_id),
                    meta,
                  });
                  toast.success(`${callable.length} Leads in Power Dialer übernommen`);
                  onOpenChange(false);
                  nav({ to: "/power-dialer" });
                }}
              >
                <PhoneCall className="h-4 w-4 mr-1.5" /> Alle anrufen
              </Button>
              <Button size="sm" className="flex-1 sm:flex-none" onClick={() => setPickerOpen(true)}>
                <UserPlus className="h-4 w-4 mr-1.5" /> Aus Pipeline
              </Button>
            </div>
          </div>

          <p className="text-xs text-muted-foreground -mt-1">
            Tipp: Mit den Checkboxen mehrere Kontakte auf einmal bearbeiten —
            <strong> Reaktivieren</strong> setzt sie zurück in die Anrufliste,
            <strong> Überspringen</strong> nimmt sie aus dem aktuellen Lauf, und
            <strong> Entfernen</strong> löscht sie endgültig aus dieser Kampagne.
          </p>

          {bulkSel.size > 0 && (
            <Card className="p-2 sticky top-0 z-10 flex flex-wrap items-center gap-2 bg-muted/60 backdrop-blur">
              <span className="text-xs font-medium px-1">{bulkSel.size} ausgewählt</span>
              <Button size="sm" variant="outline" onClick={() => bulkSetStatus("pending")}>Reaktivieren</Button>
              <Button size="sm" variant="outline" onClick={() => bulkSetStatus("skipped")}>Überspringen</Button>
              <Button size="sm" variant="destructive" onClick={bulkRemove}>
                <Trash2 className="h-3.5 w-3.5 mr-1" /> Entfernen
              </Button>
              <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setBulkSel(new Set())}>Aufheben</Button>
            </Card>
          )}

          {isLoading && <div className="text-sm text-muted-foreground py-6 text-center">Lade …</div>}

          {!isLoading && contacts?.length === 0 && (
            <Card className="p-8 text-center text-sm text-muted-foreground">
              Noch keine Kontakte in dieser Kampagne.
            </Card>
          )}

          {!isLoading && (contacts?.length ?? 0) > 0 && (
            <div className="flex items-center gap-2 text-xs text-muted-foreground px-1">
              <Checkbox
                checked={bulkSel.size > 0 && bulkSel.size === contacts!.length}
                onCheckedChange={selectAll}
              />
              <button onClick={selectAll} className="hover:underline">
                {bulkSel.size === contacts!.length ? "Alle abwählen" : "Alle auswählen"}
              </button>
            </div>
          )}

          <ul className="space-y-2">
            {contacts?.map((c: any) => {
              const ct = c.deals?.contact;
              const name = ct ? `${ct.first_name ?? ""} ${ct.last_name ?? ""}`.trim() : "—";
              const checked = bulkSel.has(c.id);
              return (
                <li key={c.id}>
                  <Card className={`p-3 flex items-start gap-3 ${checked ? "ring-1 ring-primary/40" : ""}`}>
                    <Checkbox checked={checked} onCheckedChange={() => toggleSel(c.id)} className="mt-1" />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <Link to="/leads/$id" params={{ id: c.deal_id }} className="font-medium truncate hover:underline">
                          {name || c.deals?.title || "Lead"}
                        </Link>
                        <Badge variant={STATUS_VARIANT[c.status] ?? "outline"} className="text-[10px]">{c.status}</Badge>
                        {c.outcome && <Badge variant="outline" className="text-[10px]">{c.outcome}</Badge>}
                      </div>
                      <div className="text-xs text-muted-foreground mt-0.5 flex flex-wrap gap-x-3">
                        {ct?.phone && <span className="inline-flex items-center gap-1"><Phone className="h-3 w-3" />{ct.phone}</span>}
                        {c.attempts > 0 && <span>Versuche: {c.attempts}</span>}
                        {c.next_attempt_at && (
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="h-3 w-3" />
                            nächster: {new Date(c.next_attempt_at).toLocaleString("de-DE", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}
                          </span>
                        )}
                        {c.assignee?.full_name && <span>· {c.assignee.full_name}</span>}
                      </div>
                    </div>
                    <Button size="icon" variant="ghost" className="shrink-0 h-8 w-8" onClick={() => removeContact(c.id)} title="Entfernen">
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </Card>
                </li>
              );
            })}
          </ul>
        </div>

        {orgId && campaignId && (
          <BulkAddDialog
            open={pickerOpen}
            onOpenChange={setPickerOpen}
            campaignId={campaignId}
            organizationId={orgId}
            existingDealIds={new Set((contacts ?? []).map((c: any) => c.deal_id))}
            onAdded={() => qc.invalidateQueries({ queryKey: ["campaign-contacts", campaignId] })}
          />
        )}
      </SheetContent>
    </Sheet>
  );
}

function BulkAddDialog({
  open, onOpenChange, campaignId, organizationId, existingDealIds, onAdded,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  campaignId: string;
  organizationId: string;
  existingDealIds: Set<string>;
  onAdded: () => void;
}) {
  const [search, setSearch] = useState("");
  const [stageFilter, setStageFilter] = useState<string>("__all__");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);

  const { data: stages } = useQuery({
    queryKey: ["pipeline-stages", organizationId],
    enabled: open,
    queryFn: async () => (await supabase.from("pipeline_stages")
      .select("id, name").eq("organization_id", organizationId).order("position")).data ?? [],
  });

  const { data: deals, isLoading } = useQuery({
    queryKey: ["pipeline-deals-for-add", organizationId, search, stageFilter],
    enabled: open,
    queryFn: async () => {
      let q = supabase.from("deals")
        .select("id, title, debt_amount, stage_id, contact:contact_id(first_name, last_name, phone)")
        .eq("organization_id", organizationId)
        .is("deleted_at", null)
        .is("won_at", null)
        .is("lost_at", null)
        .order("created_at", { ascending: false })
        .limit(200);
      if (stageFilter !== "__all__") q = q.eq("stage_id", stageFilter);
      if (search.trim()) q = q.ilike("title", `%${search.trim()}%`);
      return (await q).data ?? [];
    },
  });

  const candidates = useMemo(
    () => (deals ?? []).filter((d: any) => !existingDealIds.has(d.id)),
    [deals, existingDealIds]
  );

  function toggle(id: string) {
    setSelected(prev => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n; });
  }
  function toggleAll() {
    setSelected(prev => prev.size === candidates.length ? new Set() : new Set(candidates.map((d: any) => d.id)));
  }

  async function save() {
    if (selected.size === 0) return;
    setSaving(true);
    try {
      const rows = Array.from(selected).map(deal_id => ({ campaign_id: campaignId, deal_id, status: "pending" as const }));
      const { error } = await supabase.from("outreach_campaign_contacts").insert(rows);
      if (error) throw error;
      toast.success(`${rows.length} Kontakte hinzugefügt`);
      setSelected(new Set());
      onAdded();
      onOpenChange(false);
    } catch (e: any) {
      toast.error(e?.message ?? "Hinzufügen fehlgeschlagen");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Aus Pipeline hinzufügen</DialogTitle>
        </DialogHeader>

        <div className="space-y-3">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Lead suchen …" className="pl-8" />
            </div>
            <Select value={stageFilter} onValueChange={setStageFilter}>
              <SelectTrigger className="w-48"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="__all__">Alle Stages</SelectItem>
                {stages?.map((s: any) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>

          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>{candidates.length} verfügbar · {selected.size} ausgewählt · {existingDealIds.size} bereits in Kampagne</span>
            <Button variant="ghost" size="sm" onClick={toggleAll} disabled={candidates.length === 0}>
              {selected.size === candidates.length ? "Keine" : "Alle"}
            </Button>
          </div>

          <div className="border rounded-md max-h-[50vh] overflow-y-auto divide-y">
            {isLoading && <div className="p-6 text-center text-sm text-muted-foreground">Lade …</div>}
            {!isLoading && candidates.length === 0 && (
              <div className="p-6 text-center text-sm text-muted-foreground">Keine passenden Leads.</div>
            )}
            {candidates.map((d: any) => {
              const ct = d.contact;
              const name = ct ? `${ct.first_name ?? ""} ${ct.last_name ?? ""}`.trim() : "";
              return (
                <label key={d.id} className="flex items-center gap-3 p-2.5 hover:bg-muted/40 cursor-pointer">
                  <Checkbox checked={selected.has(d.id)} onCheckedChange={() => toggle(d.id)} />
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium truncate">{name || d.title || "Lead"}</div>
                    <div className="text-xs text-muted-foreground truncate">
                      {d.title && name ? <>{d.title} · </> : null}
                      {ct?.phone ?? "keine Nummer"}
                      {d.debt_amount ? <> · {Number(d.debt_amount).toLocaleString("de-DE")} €</> : null}
                    </div>
                  </div>
                </label>
              );
            })}
          </div>
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={saving}>Abbrechen</Button>
          <Button onClick={save} disabled={saving || selected.size === 0}>
            <Plus className="h-4 w-4 mr-1" />
            {saving ? "Speichere…" : `${selected.size} hinzufügen`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
