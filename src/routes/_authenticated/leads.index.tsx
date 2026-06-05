import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { useAuth } from "@/lib/auth";
import { toast } from "sonner";
import { Plus, Search, PhoneCall, Download, ArrowUp, ArrowDown, ArrowUpDown, X, Users } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useMemo } from "react";
import { ModuleExplainer } from "@/components/ModuleExplainer";
import { ScoreBadge } from "@/components/ScoreBadge";
import { CallButton } from "@/components/CallButton";
import { EditLeadDialog } from "@/components/EditLeadDialog";
import { downloadCSV } from "@/lib/csv";
import { Checkbox } from "@/components/ui/checkbox";
import { setDialerQueue } from "@/lib/dialer-queue";
import { SmartPasteField, type ParsedContact } from "@/components/SmartPasteField";

export const Route = createFileRoute("/_authenticated/leads/")({ component: Leads });

function Leads() {
  const { membership, hasPermission } = useAuth();
  const qc = useQueryClient();
  const nav = useNavigate();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [sortKey, setSortKey] = useState<string>("last_contact");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [filterStage, setFilterStage] = useState<string>("all");
  const [filterLabel, setFilterLabel] = useState<string>("all");
  const [filterCountry, setFilterCountry] = useState<string>("all");

  const toggleSort = (key: string) => {
    if (sortKey === key) setSortDir(sortDir === "asc" ? "desc" : "asc");
    else { setSortKey(key); setSortDir("asc"); }
  };
  const clearFilters = () => { setFilterStage("all"); setFilterLabel("all"); setFilterCountry("all"); setQ(""); };

  const toggleSel = (id: string) => {
    const s = new Set(selected);
    s.has(id) ? s.delete(id) : s.add(id);
    setSelected(s);
  };
  const startDialerSelected = () => {
    const callable = (leads ?? []).filter((d: any) => selected.has(d.id) && d.contacts?.phone).map((d: any) => d.id);
    if (!callable.length) { toast.error("Keine Leads mit Telefonnummer in der Auswahl"); return; }
    setDialerQueue({ source: `liste:${callable.length} Leads`, ids: callable });
    nav({ to: "/power-dialer" });
  };

  const { data: leads, isLoading } = useQuery({
    queryKey: ["leads"],
    queryFn: async () => {
      const { data, error } = await supabase.from("deals")
        .select("id, organization_id, contact_id, title, status, lead_score, lead_score_label, debt_amount, debt_country, created_at, last_contact_attempt_at, last_successful_contact_at, contacts(full_name, email, phone), pipeline_stages(name)")
        .order("created_at", { ascending: false }).limit(100);
      if (error) throw error;
      return data ?? [];
    },
  });

  const stageOptions = useMemo(
    () => Array.from(new Set((leads ?? []).map((d: any) => d.pipeline_stages?.name).filter(Boolean))) as string[],
    [leads],
  );
  const labelOptions = useMemo(
    () => Array.from(new Set((leads ?? []).map((d: any) => d.lead_score_label).filter(Boolean))) as string[],
    [leads],
  );
  const countryOptions = useMemo(
    () => Array.from(new Set((leads ?? []).map((d: any) => d.debt_country).filter(Boolean))) as string[],
    [leads],
  );

  const visibleLeads = useMemo(() => {
    let arr = (leads ?? []) as any[];
    if (q) {
      const s = q.toLowerCase();
      arr = arr.filter((d) =>
        (d.title ?? "").toLowerCase().includes(s) ||
        (d.contacts?.full_name ?? "").toLowerCase().includes(s) ||
        (d.contacts?.email ?? "").toLowerCase().includes(s) ||
        (d.contacts?.phone ?? "").toLowerCase().includes(s)
      );
    }
    if (filterStage !== "all") arr = arr.filter((d) => d.pipeline_stages?.name === filterStage);
    if (filterLabel !== "all") arr = arr.filter((d) => d.lead_score_label === filterLabel);
    if (filterCountry !== "all") arr = arr.filter((d) => d.debt_country === filterCountry);
    const get = (d: any) => {
      switch (sortKey) {
        case "name": return (d.title || d.contacts?.full_name || "").toLowerCase();
        case "contact": return (d.contacts?.email || d.contacts?.phone || "").toLowerCase();
        case "stage": return (d.pipeline_stages?.name ?? "").toLowerCase();
        case "score": return Number(d.lead_score ?? 0);
        case "debt": return Number(d.debt_amount ?? 0);
        case "country": return (d.debt_country ?? "").toLowerCase();
        case "last_contact": {
          const t = d.last_contact_attempt_at ?? d.last_successful_contact_at;
          return t ? new Date(t).getTime() : 0;
        }
        case "created_at":
        default: return new Date(d.created_at).getTime();
      }
    };
    const sorted = [...arr].sort((a, b) => {
      const av = get(a), bv = get(b);
      if (av < bv) return sortDir === "asc" ? -1 : 1;
      if (av > bv) return sortDir === "asc" ? 1 : -1;
      return 0;
    });
    return sorted;
  }, [leads, q, filterStage, filterLabel, filterCountry, sortKey, sortDir]);

  const SortIcon = ({ k }: { k: string }) => {
    if (sortKey !== k) return <ArrowUpDown className="h-3 w-3 inline-block ml-1 opacity-40" />;
    return sortDir === "asc"
      ? <ArrowUp className="h-3 w-3 inline-block ml-1" />
      : <ArrowDown className="h-3 w-3 inline-block ml-1" />;
  };
  const hasFilter = q || filterStage !== "all" || filterLabel !== "all" || filterCountry !== "all";

  const create = useMutation({
    mutationFn: async (form: { first_name: string; last_name: string; email: string; phone: string; debt_amount: string; debt_country: string; free_text: string }) => {
      if (!membership) throw new Error("Keine Organisation");
      const { data: dup } = await supabase.from("contacts")
        .select("id, full_name").eq("organization_id", membership.organization_id)
        .or(`email_normalized.eq.${form.email.trim().toLowerCase()},normalized_phone.eq.${form.phone.replace(/[^0-9+]/g,"")}`)
        .limit(1).maybeSingle();
      let contactId = dup?.id;
      if (!contactId) {
        const { data: c, error } = await supabase.from("contacts").insert({
          organization_id: membership.organization_id,
          first_name: form.first_name, last_name: form.last_name,
          email: form.email || null, phone: form.phone || null,
        }).select("id").single();
        if (error) throw error;
        contactId = c.id;
      } else if (dup) {
        toast.warning(`Bestehender Kontakt erkannt: ${dup.full_name ?? ""}. Neuer Fall wird angelegt.`);
      }
      const { data: stage } = await supabase.from("pipeline_stages").select("id, pipeline_id").eq("organization_id", membership.organization_id).eq("position", 1).maybeSingle();
      const { error: e2 } = await supabase.from("deals").insert({
        organization_id: membership.organization_id,
        contact_id: contactId,
        title: `${form.first_name} ${form.last_name}`.trim() || form.email,
        debt_amount: form.debt_amount ? Number(form.debt_amount) : null,
        debt_country: form.debt_country || null,
        free_text: form.free_text || null,
        pipeline_id: stage?.pipeline_id, stage_id: stage?.id,
      });
      if (e2) throw e2;
    },
    onSuccess: () => { toast.success("Lead angelegt"); qc.invalidateQueries({ queryKey: ["leads"] }); setOpen(false); },
    onError: (e: any) => toast.error(e.message),
  });

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-4 w-full">
      <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-serif text-2xl sm:text-3xl">Leads</h1>
          <p className="text-sm text-muted-foreground mt-1">Operative Übersicht aller Leads deiner Organisation.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 w-full md:w-auto md:justify-end">
          {selected.size > 0 && (
            <>
              <Badge variant="secondary">{selected.size} ausgewählt</Badge>
              <Button onClick={startDialerSelected}>
                <PhoneCall className="h-4 w-4 mr-2" />Power Dialer ({selected.size})
              </Button>
            </>
          )}
          <Button variant="outline" asChild>
            <Link to="/power-dialer"><PhoneCall className="h-4 w-4 mr-2" />Power Dialer</Link>
          </Button>
          <Button variant="outline" onClick={() => {
            if (!visibleLeads?.length) return;
            downloadCSV(`leads_${new Date().toISOString().slice(0,10)}.csv`, [
              ["Titel","Name","E-Mail","Telefon","Phase","Score","Label","Schulden","Land","Letzter Kontakt","Erstellt"],
              ...visibleLeads.map((d: any) => [
                d.title ?? "", d.contacts?.full_name ?? "", d.contacts?.email ?? "", d.contacts?.phone ?? "",
                d.pipeline_stages?.name ?? "", d.lead_score ?? 0, d.lead_score_label ?? "",
                d.debt_amount ?? "", d.debt_country ?? "",
                (d.last_contact_attempt_at ?? d.last_successful_contact_at) ? new Date(d.last_contact_attempt_at ?? d.last_successful_contact_at).toLocaleString("de-DE") : "",
                new Date(d.created_at).toLocaleString("de-DE"),
              ]),
            ]);
          }}><Download className="h-4 w-4 mr-2" />CSV-Export</Button>
          {hasPermission("create_leads") && (
            <Dialog open={open} onOpenChange={setOpen}>
              <DialogTrigger asChild><Button><Plus className="h-4 w-4 mr-2" />Neuer Lead</Button></DialogTrigger>
              <NewLeadDialog onSubmit={(f) => create.mutate(f)} busy={create.isPending} />
            </Dialog>
          )}
        </div>
      </div>

      <ModuleExplainer
        intro="Hier verwaltest du alle Interessenten und Fälle deiner Organisation an einem zentralen Ort. Jeder Lead enthält Kontaktdaten, Phase, Score und Aktionen — von hier aus startest du Anrufe, Termine und Aufgaben. Mehrfachauswahl füllt direkt den Power Dialer."
        benefits={[
          "Eine Quelle der Wahrheit für alle Leads — keine Excel-Listen mehr",
          "Score zeigt sofort, welche Leads die höchste Abschlusswahrscheinlichkeit haben",
          "CSV-Export für Reporting, Power-Dialer-Übergabe für effiziente Telefonie",
        ]}
        sections={[
          {
            title: "Wichtige Felder",
            items: [
              { label: "Name & Kontakt", description: "Voller Name, E-Mail, Telefon — direkt anrufbar." },
              { label: "Phase", description: "Aktueller Schritt in der Pipeline." },
              { label: "Lead-Score", description: "0–100, automatisch aus Verhalten & Daten berechnet." },
              { label: "Schulden / Land", description: "Fall-spezifische Eckdaten für Qualifikation." },
            ],
          },
        ]}
      />
      <div className="flex flex-col lg:flex-row gap-2 lg:items-center">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Suche Name, E-Mail, Telefon, Titel …" className="pl-9" />
        </div>
        <div className="flex flex-wrap gap-2">
          <Select value={filterStage} onValueChange={setFilterStage}>
            <SelectTrigger className="w-[160px]"><SelectValue placeholder="Phase" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Alle Phasen</SelectItem>
              {stageOptions.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={filterLabel} onValueChange={setFilterLabel}>
            <SelectTrigger className="w-[160px]"><SelectValue placeholder="Bewertung" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Alle Bewertungen</SelectItem>
              {labelOptions.map((s) => <SelectItem key={s} value={s}>{({cold:"Kalt",warm:"Warm",hot:"Heiß",critical:"Kritisch"} as Record<string,string>)[s] ?? s}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={filterCountry} onValueChange={setFilterCountry}>
            <SelectTrigger className="w-[140px]"><SelectValue placeholder="Land" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Alle Länder</SelectItem>
              {countryOptions.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
            </SelectContent>
          </Select>
          {hasFilter && (
            <Button variant="ghost" size="sm" onClick={clearFilters}>
              <X className="h-4 w-4 mr-1" />Filter zurücksetzen
            </Button>
          )}
        </div>
        <div className="text-xs text-muted-foreground lg:ml-auto">
          {visibleLeads.length} von {leads?.length ?? 0}
        </div>
      </div>
      <Card>
        <div className="overflow-x-auto">
          <table className="w-full text-sm border-separate border-spacing-0 min-w-[900px]">
            <thead className="bg-muted/50 text-xs uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="w-8 p-3"></th>
                <th className="text-left p-3"><button type="button" onClick={() => toggleSort("name")} className="hover:text-foreground inline-flex items-center uppercase tracking-wider">Name<SortIcon k="name" /></button></th>
                <th className="text-left p-3"><button type="button" onClick={() => toggleSort("contact")} className="hover:text-foreground inline-flex items-center uppercase tracking-wider">Kontakt<SortIcon k="contact" /></button></th>
                <th className="text-left p-3"><button type="button" onClick={() => toggleSort("stage")} className="hover:text-foreground inline-flex items-center uppercase tracking-wider">Phase<SortIcon k="stage" /></button></th>
                <th className="text-right p-3"><button type="button" onClick={() => toggleSort("score")} className="hover:text-foreground inline-flex items-center uppercase tracking-wider">Score<SortIcon k="score" /></button></th>
                <th className="text-right p-3"><button type="button" onClick={() => toggleSort("debt")} className="hover:text-foreground inline-flex items-center uppercase tracking-wider">Schulden<SortIcon k="debt" /></button></th>
                <th className="text-left p-3"><button type="button" onClick={() => toggleSort("country")} className="hover:text-foreground inline-flex items-center uppercase tracking-wider">Land<SortIcon k="country" /></button></th>
                <th className="text-left p-3"><button type="button" onClick={() => toggleSort("last_contact")} className="hover:text-foreground inline-flex items-center uppercase tracking-wider">Letzter Kontakt<SortIcon k="last_contact" /></button></th>
                <th className="text-left p-3"><button type="button" onClick={() => toggleSort("created_at")} className="hover:text-foreground inline-flex items-center uppercase tracking-wider">Erstellt<SortIcon k="created_at" /></button></th>
                <th className="text-right p-3 w-[200px] whitespace-nowrap bg-muted/50">Aktionen</th>

              </tr>
            </thead>
            <tbody>
              {isLoading && <tr><td colSpan={10} className="p-6 text-center text-muted-foreground">Wird geladen …</td></tr>}
              {!isLoading && visibleLeads.length === 0 && (
                <tr><td colSpan={10} className="p-12 text-center">
                  <div className="flex flex-col items-center gap-2 text-muted-foreground">
                    <Users className="h-10 w-10 opacity-40" strokeWidth={1.25} />
                    <div className="font-medium text-foreground">{hasFilter ? "Keine Treffer" : "Noch keine Leads"}</div>
                    <p className="text-sm max-w-md">
                      {hasFilter
                        ? "Keine Leads passen zu den aktuellen Filtern. Setze die Filter zurück oder passe sie an."
                        : "Importiere bestehende Kontakte oder lege deinen ersten Lead manuell an."}
                    </p>
                  </div>
                </td></tr>
              )}
              {visibleLeads.map((d: any) => (
                <tr
                  key={d.id}
                  onClick={() => nav({ to: "/leads/$id", params: { id: d.id } })}
                  className="group border-t hover:bg-muted/30 cursor-pointer"
                >
                  <td className="p-3" onClick={(e) => e.stopPropagation()}>
                    <Checkbox
                      checked={selected.has(d.id)}
                      disabled={!d.contacts?.phone}
                      onCheckedChange={() => toggleSel(d.id)}
                    />
                  </td>
                  <td className="p-3 font-medium">{d.title || d.contacts?.full_name || "—"}</td>
                  <td className="p-3 text-muted-foreground">{d.contacts?.email}<br/><span className="text-xs">{d.contacts?.phone}</span></td>
                  <td className="p-3"><Badge variant="secondary">{d.pipeline_stages?.name ?? "—"}</Badge></td>
                  <td className="p-3 text-right">
                    <span className="font-mono mr-2">{d.lead_score}</span>
                    <ScoreBadge value={d.lead_score} />
                  </td>
                  <td className="p-3 text-right font-mono">{d.debt_amount ? `${Number(d.debt_amount).toLocaleString("de-DE")} €` : "—"}</td>
                  <td className="p-3">{d.debt_country ?? "—"}</td>
                  <td className="p-3 text-muted-foreground">{(() => { const t = d.last_contact_attempt_at ?? d.last_successful_contact_at; return t ? new Date(t).toLocaleDateString("de-DE") : "—"; })()}</td>
                  <td className="p-3 text-muted-foreground">{new Date(d.created_at).toLocaleDateString("de-DE")}</td>
                  <td className="p-3 text-right whitespace-nowrap bg-background group-hover:bg-muted/30 border-t" onClick={(e) => e.stopPropagation()}>
                    <div className="flex items-center justify-end gap-1.5">
                      <CallButton phone={d.contacts?.phone} label="Anrufen" caseId={d.id} contactId={d.contact_id} />
                      <EditLeadDialog
                        caseId={d.id}
                        organizationId={d.organization_id}
                        trigger={<Button size="sm" variant="ghost">Bearbeiten</Button>}
                      />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

function NewLeadDialog({ onSubmit, busy }: { onSubmit: (f: any) => void; busy: boolean }) {
  const [f, setF] = useState({ first_name: "", last_name: "", email: "", phone: "", debt_amount: "", debt_country: "", free_text: "" });
  const apply = (p: ParsedContact) => {
    setF((prev) => ({
      first_name: p.first_name || prev.first_name,
      last_name: p.last_name || prev.last_name,
      email: p.email || prev.email,
      phone: p.phone || prev.phone,
      debt_amount: p.debt_amount != null ? String(p.debt_amount) : prev.debt_amount,
      debt_country: p.debt_country || prev.debt_country,
      free_text: p.free_text || prev.free_text,
    }));
  };
  return (
    <DialogContent className="max-w-lg w-[calc(100%-1.5rem)] sm:w-full max-h-[90vh] overflow-y-auto p-4 sm:p-6">
      <DialogHeader><DialogTitle>Neuen Lead anlegen</DialogTitle></DialogHeader>
      <form
        onSubmit={(e) => { e.preventDefault(); if (!busy) onSubmit(f); }}
        className="space-y-3"
      >
        <SmartPasteField onApply={apply} />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div><Label htmlFor="nl-first">Vorname</Label><Input id="nl-first" name="given-name" autoComplete="given-name" autoFocus value={f.first_name} onChange={(e) => setF({...f, first_name: e.target.value})} /></div>
          <div><Label htmlFor="nl-last">Nachname</Label><Input id="nl-last" name="family-name" autoComplete="family-name" value={f.last_name} onChange={(e) => setF({...f, last_name: e.target.value})} /></div>
          <div><Label htmlFor="nl-email">E-Mail</Label><Input id="nl-email" type="email" name="email" autoComplete="email" value={f.email} onChange={(e) => setF({...f, email: e.target.value})} /></div>
          <div><Label htmlFor="nl-phone">Telefon</Label><Input id="nl-phone" type="tel" name="tel" autoComplete="tel" value={f.phone} onChange={(e) => setF({...f, phone: e.target.value})} /></div>
          <div><Label htmlFor="nl-debt">Schuldenhöhe (€)</Label><Input id="nl-debt" type="number" inputMode="decimal" value={f.debt_amount} onChange={(e) => setF({...f, debt_amount: e.target.value})} /></div>
          <div><Label htmlFor="nl-country">Land der Schulden</Label><Input id="nl-country" name="country" autoComplete="country-name" value={f.debt_country} onChange={(e) => setF({...f, debt_country: e.target.value})} /></div>
          <div className="sm:col-span-2"><Label htmlFor="nl-note">Notiz zum Lead</Label><Input id="nl-note" value={f.free_text} onChange={(e) => setF({...f, free_text: e.target.value})} /></div>
        </div>
        <DialogFooter className="flex-col-reverse sm:flex-row gap-2 sm:gap-0 mt-4">
          <Button type="submit" disabled={busy} className="w-full sm:w-auto">{busy ? "Speichern …" : "Anlegen"}</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}
