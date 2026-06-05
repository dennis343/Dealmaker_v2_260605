// DSGVO-Modul — Auskunfts-/Löschanträge, Einwilligungs-Log, Aufbewahrung.
// Eine Seite mit drei Tabs. Server-Funktionen siehe src/lib/dsgvo.functions.ts.
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useAuth } from "@/lib/auth";
import {
  listDsgvoRequests, createDsgvoRequest, updateDsgvoRequest, fulfillDataExport,
  listConsents, recordConsent,
  listRetentionPolicies, upsertRetentionPolicy,
} from "@/lib/dsgvo.functions";
import { Download, ShieldCheck, Clock, Plus } from "lucide-react";

export const Route = createFileRoute("/_authenticated/admin/dsgvo")({ component: DsgvoPage });

const ENTITIES: Array<{ key: "leads"|"calls"|"messages"|"tasks"|"audit_logs"|"call_recordings"|"transcripts"; label: string }> = [
  { key: "leads",           label: "Leads" },
  { key: "calls",           label: "Anrufe (Metadaten)" },
  { key: "call_recordings", label: "Anruf-Aufzeichnungen" },
  { key: "transcripts",     label: "Transkripte" },
  { key: "messages",        label: "Nachrichten" },
  { key: "tasks",           label: "Aufgaben" },
  { key: "audit_logs",      label: "Audit-Logs" },
];

function DsgvoPage() {
  const { membership, hasPermission } = useAuth();
  const orgId = membership?.organization_id;

  if (!hasPermission("manage_system_settings")) {
    return <Card className="p-6"><p className="text-sm">Keine Berechtigung. „Datenschutz (DSGVO)" erfordert die Berechtigung <code>manage_system_settings</code>.</p></Card>;
  }
  if (!orgId) return <Card className="p-6"><p className="text-sm">Lade Organisation …</p></Card>;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold flex items-center gap-2"><ShieldCheck className="h-5 w-5" /> Datenschutz (DSGVO)</h1>
        <p className="text-sm text-muted-foreground">Auskunfts- und Löschanträge, Einwilligungs-Log und Aufbewahrungs-Regeln deiner Organisation.</p>
      </div>

      <Tabs defaultValue="requests" className="space-y-4">
        <TabsList>
          <TabsTrigger value="requests">Anträge</TabsTrigger>
          <TabsTrigger value="consents">Einwilligungen</TabsTrigger>
          <TabsTrigger value="retention">Aufbewahrung</TabsTrigger>
        </TabsList>
        <TabsContent value="requests"><RequestsTab orgId={orgId} /></TabsContent>
        <TabsContent value="consents"><ConsentsTab orgId={orgId} /></TabsContent>
        <TabsContent value="retention"><RetentionTab orgId={orgId} /></TabsContent>
      </Tabs>
    </div>
  );
}

// ─── Requests ──────────────────────────────────────────────
function RequestsTab({ orgId }: { orgId: string }) {
  const qc = useQueryClient();
  const list = useServerFn(listDsgvoRequests);
  const create = useServerFn(createDsgvoRequest);
  const update = useServerFn(updateDsgvoRequest);
  const fulfill = useServerFn(fulfillDataExport);

  const { data, isLoading } = useQuery({
    queryKey: ["dsgvo-requests", orgId],
    queryFn: () => list({ data: { organizationId: orgId } }),
  });

  const refresh = () => qc.invalidateQueries({ queryKey: ["dsgvo-requests", orgId] });

  const mCreate = useMutation({
    mutationFn: (vars: any) => create({ data: { organizationId: orgId, ...vars } }),
    onSuccess: () => { toast.success("Antrag angelegt"); refresh(); },
    onError: (e: any) => toast.error(e?.message ?? "Fehler"),
  });
  const mUpdate = useMutation({
    mutationFn: (vars: any) => update({ data: { organizationId: orgId, ...vars } }),
    onSuccess: () => { toast.success("Gespeichert"); refresh(); },
    onError: (e: any) => toast.error(e?.message ?? "Fehler"),
  });
  const mFulfill = useMutation({
    mutationFn: (id: string) => fulfill({ data: { organizationId: orgId, id } }),
    onSuccess: () => { toast.success("Auskunft generiert"); refresh(); },
    onError: (e: any) => toast.error(e?.message ?? "Fehler"),
  });

  return (
    <div className="space-y-3">
      <div className="flex justify-between items-center">
        <p className="text-sm text-muted-foreground">{data?.length ?? 0} Anträge</p>
        <NewRequestDialog onSubmit={(v) => mCreate.mutate(v)} />
      </div>
      {isLoading ? <p className="text-sm">Lade …</p> : (
        <Card className="overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-xs uppercase text-muted-foreground">
              <tr>
                <th className="text-left p-3">Eingang</th>
                <th className="text-left p-3">Typ</th>
                <th className="text-left p-3">Betroffene Person</th>
                <th className="text-left p-3">Status</th>
                <th className="text-left p-3">Notizen</th>
                <th className="text-right p-3">Aktion</th>
              </tr>
            </thead>
            <tbody>
              {(data ?? []).map((r: any) => (
                <tr key={r.id} className="border-t align-top">
                  <td className="p-3 text-muted-foreground">{new Date(r.requested_at).toLocaleString("de-DE")}</td>
                  <td className="p-3"><Badge variant={r.request_type === "deletion" ? "destructive" : "secondary"}>{r.request_type === "export" ? "Auskunft" : "Löschung"}</Badge></td>
                  <td className="p-3"><div>{r.subject_email ?? "—"}</div><div className="text-xs text-muted-foreground">{r.subject_type}{r.subject_id ? ` · ${r.subject_id.slice(0, 8)}…` : ""}</div></td>
                  <td className="p-3">
                    <Select value={r.status} onValueChange={(status) => mUpdate.mutate({ id: r.id, status })}>
                      <SelectTrigger className="h-8 w-36"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="open">Offen</SelectItem>
                        <SelectItem value="in_progress">In Bearbeitung</SelectItem>
                        <SelectItem value="completed">Erledigt</SelectItem>
                        <SelectItem value="rejected">Abgelehnt</SelectItem>
                      </SelectContent>
                    </Select>
                  </td>
                  <td className="p-3 text-xs text-muted-foreground max-w-xs truncate">{r.notes ?? "—"}</td>
                  <td className="p-3 text-right space-x-1">
                    {r.request_type === "export" && r.status !== "completed" && (
                      <Button size="sm" variant="outline" onClick={() => mFulfill.mutate(r.id)} disabled={mFulfill.isPending}><ShieldCheck className="h-3.5 w-3.5 mr-1" />Auskunft</Button>
                    )}
                    {r.export_payload && (
                      <Button size="sm" variant="ghost" onClick={() => downloadJson(`auskunft-${r.id}.json`, r.export_payload)}><Download className="h-3.5 w-3.5 mr-1" />JSON</Button>
                    )}
                  </td>
                </tr>
              ))}
              {(data ?? []).length === 0 && (
                <tr><td colSpan={6} className="p-6 text-center text-sm text-muted-foreground">Noch keine Anträge.</td></tr>
              )}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}

function NewRequestDialog({ onSubmit }: { onSubmit: (v: any) => void }) {
  const [open, setOpen] = useState(false);
  const [requestType, setRequestType] = useState<"export"|"deletion">("export");
  const [subjectType, setSubjectType] = useState<"lead"|"contact"|"user">("lead");
  const [subjectId, setSubjectId] = useState("");
  const [subjectEmail, setSubjectEmail] = useState("");
  const [notes, setNotes] = useState("");

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button size="sm"><Plus className="h-4 w-4 mr-1" />Neuer Antrag</Button></DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>Neuer DSGVO-Antrag</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Antragstyp</Label>
              <Select value={requestType} onValueChange={(v: any) => setRequestType(v)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="export">Auskunft (Art. 15)</SelectItem>
                  <SelectItem value="deletion">Löschung (Art. 17)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Betroffene Entität</Label>
              <Select value={subjectType} onValueChange={(v: any) => setSubjectType(v)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="lead">Lead</SelectItem>
                  <SelectItem value="contact">Kontakt</SelectItem>
                  <SelectItem value="user">Nutzer</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div>
            <Label>Lead/Kontakt-ID (optional)</Label>
            <Input value={subjectId} onChange={(e) => setSubjectId(e.target.value)} placeholder="UUID falls bekannt" />
          </div>
          <div>
            <Label>E-Mail der betroffenen Person</Label>
            <Input type="email" value={subjectEmail} onChange={(e) => setSubjectEmail(e.target.value)} placeholder="person@example.com" />
          </div>
          <div>
            <Label>Notiz</Label>
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setOpen(false)}>Abbrechen</Button>
            <Button onClick={() => {
              onSubmit({
                requestType,
                subjectType,
                subjectId: subjectId.trim() || null,
                subjectEmail: subjectEmail.trim() || null,
                notes: notes.trim() || null,
              });
              setOpen(false);
              setSubjectId(""); setSubjectEmail(""); setNotes("");
            }}>Anlegen</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ─── Consents ──────────────────────────────────────────────
function ConsentsTab({ orgId }: { orgId: string }) {
  const qc = useQueryClient();
  const list = useServerFn(listConsents);
  const record = useServerFn(recordConsent);
  const { data, isLoading } = useQuery({
    queryKey: ["dsgvo-consents", orgId],
    queryFn: () => list({ data: { organizationId: orgId } }),
  });
  const mRecord = useMutation({
    mutationFn: (vars: any) => record({ data: { organizationId: orgId, ...vars } }),
    onSuccess: () => { toast.success("Eintrag protokolliert"); qc.invalidateQueries({ queryKey: ["dsgvo-consents", orgId] }); },
    onError: (e: any) => toast.error(e?.message ?? "Fehler"),
  });

  return (
    <div className="space-y-3">
      <div className="flex justify-between items-center">
        <p className="text-sm text-muted-foreground">{data?.length ?? 0} Einträge</p>
        <NewConsentDialog onSubmit={(v) => mRecord.mutate(v)} />
      </div>
      {isLoading ? <p className="text-sm">Lade …</p> : (
        <Card className="overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-xs uppercase text-muted-foreground">
              <tr>
                <th className="text-left p-3">Zeit</th>
                <th className="text-left p-3">Person</th>
                <th className="text-left p-3">Typ</th>
                <th className="text-left p-3">Status</th>
                <th className="text-left p-3">Quelle</th>
              </tr>
            </thead>
            <tbody>
              {(data ?? []).map((c: any) => (
                <tr key={c.id} className="border-t">
                  <td className="p-3 text-muted-foreground">{new Date(c.recorded_at).toLocaleString("de-DE")}</td>
                  <td className="p-3">{c.subject_email ?? c.subject_id?.slice(0, 8) ?? "—"} <span className="text-xs text-muted-foreground">({c.subject_type})</span></td>
                  <td className="p-3">{c.consent_type}</td>
                  <td className="p-3"><Badge variant={c.granted ? "default" : "destructive"}>{c.granted ? "Erteilt" : "Entzogen"}</Badge></td>
                  <td className="p-3 text-muted-foreground text-xs">{c.source ?? "—"}</td>
                </tr>
              ))}
              {(data ?? []).length === 0 && (
                <tr><td colSpan={5} className="p-6 text-center text-sm text-muted-foreground">Noch keine Einträge.</td></tr>
              )}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}

function NewConsentDialog({ onSubmit }: { onSubmit: (v: any) => void }) {
  const [open, setOpen] = useState(false);
  const [subjectType, setSubjectType] = useState<"lead"|"contact"|"user">("lead");
  const [subjectEmail, setSubjectEmail] = useState("");
  const [consentType, setConsentType] = useState<"marketing"|"recording"|"tracking"|"dpa"|"other">("marketing");
  const [granted, setGranted] = useState(true);
  const [source, setSource] = useState("");

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button size="sm" variant="outline"><Plus className="h-4 w-4 mr-1" />Eintrag</Button></DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>Einwilligung protokollieren</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Entität</Label>
              <Select value={subjectType} onValueChange={(v: any) => setSubjectType(v)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="lead">Lead</SelectItem>
                  <SelectItem value="contact">Kontakt</SelectItem>
                  <SelectItem value="user">Nutzer</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Typ</Label>
              <Select value={consentType} onValueChange={(v: any) => setConsentType(v)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="marketing">Marketing</SelectItem>
                  <SelectItem value="recording">Aufzeichnung</SelectItem>
                  <SelectItem value="tracking">Tracking</SelectItem>
                  <SelectItem value="dpa">AV-Vertrag</SelectItem>
                  <SelectItem value="other">Sonstiges</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div>
            <Label>E-Mail der Person</Label>
            <Input type="email" value={subjectEmail} onChange={(e) => setSubjectEmail(e.target.value)} />
          </div>
          <div>
            <Label>Quelle / Beleg</Label>
            <Input value={source} onChange={(e) => setSource(e.target.value)} placeholder="z. B. Formular X, Telefonat am …" />
          </div>
          <div className="flex items-center gap-2">
            <Switch checked={granted} onCheckedChange={setGranted} />
            <Label className="!m-0">{granted ? "Einwilligung erteilt" : "Einwilligung entzogen"}</Label>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setOpen(false)}>Abbrechen</Button>
            <Button onClick={() => {
              onSubmit({ subjectType, subjectEmail: subjectEmail.trim() || null, consentType, granted, source: source.trim() || null });
              setOpen(false);
              setSubjectEmail(""); setSource("");
            }}>Speichern</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ─── Retention ─────────────────────────────────────────────
function RetentionTab({ orgId }: { orgId: string }) {
  const qc = useQueryClient();
  const list = useServerFn(listRetentionPolicies);
  const upsert = useServerFn(upsertRetentionPolicy);
  const { data, isLoading } = useQuery({
    queryKey: ["dsgvo-retention", orgId],
    queryFn: () => list({ data: { organizationId: orgId } }),
  });
  const mUpsert = useMutation({
    mutationFn: (vars: any) => upsert({ data: { organizationId: orgId, ...vars } }),
    onSuccess: () => { toast.success("Regel gespeichert"); qc.invalidateQueries({ queryKey: ["dsgvo-retention", orgId] }); },
    onError: (e: any) => toast.error(e?.message ?? "Fehler"),
  });

  const byEntity = new Map<string, any>((data ?? []).map((r: any) => [r.entity, r]));

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground flex items-center gap-2"><Clock className="h-4 w-4" /> Lege fest, wie lange Daten je Kategorie aufbewahrt werden. Ist „Automatisch löschen" aktiv, entfernt der tägliche Retention-Job (03:15 UTC) Datensätze älter als die Soll-Dauer (max. 1.000 pro Kategorie/Org und Lauf).</p>
      {isLoading ? <p className="text-sm">Lade …</p> : (
        <Card className="overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-xs uppercase text-muted-foreground">
              <tr>
                <th className="text-left p-3">Daten-Kategorie</th>
                <th className="text-left p-3">Aufbewahrung (Tage)</th>
                <th className="text-left p-3">Automatisch löschen</th>
                <th className="text-left p-3">Notiz</th>
                <th className="text-right p-3"></th>
              </tr>
            </thead>
            <tbody>
              {ENTITIES.map((e) => {
                const existing = byEntity.get(e.key);
                return <RetentionRow key={e.key} entity={e.key} label={e.label} existing={existing} onSave={(v) => mUpsert.mutate({ entity: e.key, ...v })} pending={mUpsert.isPending} />;
              })}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}

function RetentionRow({ entity, label, existing, onSave, pending }: { entity: string; label: string; existing: any; onSave: (v: any) => void; pending: boolean }) {
  const [days, setDays] = useState<string>(String(existing?.retention_days ?? 730));
  const [auto, setAuto] = useState<boolean>(!!existing?.auto_delete);
  const [notes, setNotes] = useState<string>(existing?.notes ?? "");
  return (
    <tr className="border-t align-middle">
      <td className="p-3 font-medium">{label}</td>
      <td className="p-3"><Input type="number" min={0} max={36500} className="w-28 h-8" value={days} onChange={(e) => setDays(e.target.value)} /></td>
      <td className="p-3"><Switch checked={auto} onCheckedChange={setAuto} /></td>
      <td className="p-3"><Input value={notes} onChange={(e) => setNotes(e.target.value)} className="h-8" placeholder="optional" /></td>
      <td className="p-3 text-right">
        <Button size="sm" disabled={pending} onClick={() => onSave({ retentionDays: Number(days) || 0, autoDelete: auto, notes: notes.trim() || null })}>Speichern</Button>
      </td>
    </tr>
  );
}

function downloadJson(filename: string, payload: unknown) {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}
