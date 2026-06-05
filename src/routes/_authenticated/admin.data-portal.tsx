import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Upload, Download, RotateCcw, PlayCircle, FileSpreadsheet, AlertCircle, Plus, X, ArrowRight } from "lucide-react";
import {
  createImportJob, parseImportPreview, saveImportMapping, validateImportPreview,
  runImportJob, rollbackImportJob, listImportJobs, exportEntity, proposeCustomField,
} from "@/lib/data-portal.functions";
import {
  EXPORT_ENTITY_LABEL, TARGET_FIELDS, type ImportEntity, type Mapping, type Dedupe,
  type Transform, type MergeStrategy,
} from "@/lib/data-portal/schema";

export const Route = createFileRoute("/_authenticated/admin/data-portal")({
  component: DataPortalPage,
  head: () => ({ meta: [{ title: "Daten-Portal — Import & Export" }] }),
});

function DataPortalPage() {
  const { membership, hasPermission } = useAuth();
  const orgId = membership?.organization_id;
  if (!orgId || !hasPermission("manage_system_settings")) {
    return <Card className="p-6 text-sm text-muted-foreground">Nur Admins mit „manage_system_settings" haben Zugriff.</Card>;
  }
  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-serif text-xl">Daten-Portal</h2>
        <p className="text-sm text-muted-foreground">
          Import und Export von Stammdaten — für einen reibungslosen Umstieg ohne Datenverlust.
        </p>
      </div>
      <Tabs defaultValue="import">
        <TabsList>
          <TabsTrigger value="import"><Upload className="h-4 w-4 mr-1" />Import</TabsTrigger>
          <TabsTrigger value="export"><Download className="h-4 w-4 mr-1" />Export</TabsTrigger>
        </TabsList>
        <TabsContent value="import" className="space-y-4 pt-4">
          <ImportPanel orgId={orgId} />
          <JobsList orgId={orgId} />
        </TabsContent>
        <TabsContent value="export" className="space-y-4 pt-4">
          <ExportPanel orgId={orgId} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

// ─── Import ───────────────────────────────────────────────────────────
function ImportPanel({ orgId }: { orgId: string }) {
  const qc = useQueryClient();
  const create = useServerFn(createImportJob);
  const parse = useServerFn(parseImportPreview);
  const saveMap = useServerFn(saveImportMapping);
  const validate = useServerFn(validateImportPreview);
  const run = useServerFn(runImportJob);
  const propose = useServerFn(proposeCustomField);

  const [entity, setEntity] = useState<ImportEntity>("leads");
  const fileRef = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState<"upload" | "mapping" | "done">("upload");
  const [jobId, setJobId] = useState<string | null>(null);
  const [headers, setHeaders] = useState<string[]>([]);
  const [preview, setPreview] = useState<Record<string, string>[]>([]);
  const [mapping, setMapping] = useState<Mapping>({ targets: {}, ignored: [] });
  const [dedupe, setDedupe] = useState<Dedupe>({ matchKey: "email", conflict: "update_fill" });
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ inserted: number; updated: number; skipped: number; errored: number; total: number } | null>(null);

  const targetFields = TARGET_FIELDS[entity];

  const handleUpload = async (file: File) => {
    if (file.size > 20 * 1024 * 1024) return toast.error("Datei zu groß (Max 20 MB)");
    setBusy(true);
    try {
      const job = await create({ data: { organizationId: orgId, entity, filename: file.name } });
      const { error: upErr } = await supabase.storage.from("imports").upload(job.path, file, { upsert: true, contentType: file.type || "application/octet-stream" });
      if (upErr) throw new Error(upErr.message);
      const preview = await parse({ data: { organizationId: orgId, jobId: job.jobId } });
      setJobId(job.jobId);
      setHeaders(preview.headers);
      setPreview(preview.preview);
      setMapping(preview.suggestedMapping);
      setStep("mapping");
    } catch (e) {
      toast.error((e as Error).message);
    } finally { setBusy(false); }
  };

  const handleRun = async () => {
    if (!jobId) return;
    setBusy(true);
    try {
      await saveMap({ data: { organizationId: orgId, jobId, mapping, dedupe } });
      await validate({ data: { organizationId: orgId, jobId } });
      const res = await run({ data: { organizationId: orgId, jobId } });
      setResult(res);
      setStep("done");
      qc.invalidateQueries({ queryKey: ["import-jobs"] });
      toast.success(`Import abgeschlossen: ${res.inserted} neu, ${res.updated} aktualisiert`);
    } catch (e) {
      toast.error((e as Error).message);
    } finally { setBusy(false); }
  };

  const reset = () => {
    setStep("upload"); setJobId(null); setHeaders([]); setPreview([]);
    setMapping({ targets: {}, ignored: [] }); setResult(null);
    if (fileRef.current) fileRef.current.value = "";
  };

  if (step === "done" && result) {
    return (
      <Card className="p-5 space-y-3">
        <div className="flex items-center gap-2"><PlayCircle className="h-5 w-5 text-primary" /><h3 className="font-medium">Import abgeschlossen</h3></div>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-sm">
          <Stat label="Gesamt" value={result.total} />
          <Stat label="Neu" value={result.inserted} accent="text-primary" />
          <Stat label="Aktualisiert" value={result.updated} />
          <Stat label="Übersprungen" value={result.skipped} />
          <Stat label="Fehler" value={result.errored} accent={result.errored > 0 ? "text-destructive" : undefined} />
        </div>
        <Button onClick={reset} variant="outline" size="sm">Neuen Import starten</Button>
      </Card>
    );
  }

  if (step === "mapping" && jobId) {
    return (
      <MappingStep
        entity={entity}
        headers={headers}
        preview={preview}
        targetFields={targetFields}
        mapping={mapping}
        setMapping={setMapping}
        dedupe={dedupe}
        setDedupe={setDedupe}
        busy={busy}
        onRun={handleRun}
        onCancel={reset}
        onPropose={async (header) => {
          await propose({ data: { organizationId: orgId, entity, header, samples: preview.slice(0, 5).map((r) => r[header] ?? "") } });
          toast.success('Vorschlag gespeichert — unter „Felder (Leads)" anlegen, dann steht er im Mapping zur Verfügung.');
        }}
      />
    );
  }

  return (
    <Card className="p-5 space-y-4">
      <h3 className="font-medium">Neue Daten importieren</h3>
      <div className="grid sm:grid-cols-2 gap-3">
        <div>
          <Label>Zielentität</Label>
          <Select value={entity} onValueChange={(v) => setEntity(v as ImportEntity)}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              {Object.entries(EXPORT_ENTITY_LABEL).map(([k, v]) => (
                <SelectItem key={k} value={k}>{v}{k !== "leads" ? " (in Vorbereitung)" : ""}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label>Datei (CSV, TSV, XLSX, JSON · max. 20 MB)</Label>
          <Input
            ref={fileRef}
            type="file"
            accept=".csv,.tsv,.txt,.xlsx,.xls,.json"
            disabled={busy}
            onChange={(e) => { const f = e.target.files?.[0]; if (f) handleUpload(f); }}
          />
        </div>
      </div>
      {entity !== "leads" && (
        <div className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300 flex gap-2">
          <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
          Aktuell ist nur der Lead-Import vollständig implementiert. Weitere Entitäten folgen.
        </div>
      )}
      {busy && <p className="text-xs text-muted-foreground">Lade & parse …</p>}
    </Card>
  );
}

function Stat({ label, value, accent }: { label: string; value: number; accent?: string }) {
  return (
    <div className="rounded-md border p-3">
      <div className="text-[11px] uppercase text-muted-foreground">{label}</div>
      <div className={`text-2xl font-semibold ${accent ?? ""}`}>{value}</div>
    </div>
  );
}

// ─── Mapping Step ─────────────────────────────────────────────────────
function MappingStep(props: {
  entity: ImportEntity;
  headers: string[];
  preview: Record<string, string>[];
  targetFields: typeof TARGET_FIELDS[ImportEntity];
  mapping: Mapping;
  setMapping: (m: Mapping) => void;
  dedupe: Dedupe;
  setDedupe: (d: Dedupe) => void;
  busy: boolean;
  onRun: () => void;
  onCancel: () => void;
  onPropose: (header: string) => Promise<void>;
}) {
  const { entity, headers, preview, targetFields, mapping, setMapping, dedupe, setDedupe, busy, onRun, onCancel, onPropose } = props;

  // Build per-header mapping view: which target uses this header?
  const headerToTarget = useMemo(() => {
    const m: Record<string, { key: string; transforms?: Transform[] }> = {};
    for (const [key, def] of Object.entries(mapping.targets)) {
      for (const s of def.sources) m[s.header] = { key, transforms: s.transforms };
    }
    return m;
  }, [mapping]);

  const setHeaderTarget = (header: string, targetKey: string | null) => {
    const next: Mapping = { targets: { ...mapping.targets }, ignored: [...mapping.ignored] };
    // remove header from any existing target
    for (const k of Object.keys(next.targets)) {
      next.targets[k] = {
        ...next.targets[k],
        sources: next.targets[k].sources.filter((s) => s.header !== header),
      };
      if (next.targets[k].sources.length === 0) delete next.targets[k];
    }
    next.ignored = next.ignored.filter((h) => h !== header);
    if (targetKey === null) {
      next.ignored.push(header);
    } else if (targetKey !== "__ignore__") {
      const tf = targetFields.find((f) => f.key === targetKey);
      const defaults: Transform[] = ["trim"];
      if (tf?.type === "email") defaults.push("lower");
      if (tf?.type === "phone") defaults.push("phone_normalize");
      const existing = next.targets[targetKey];
      if (existing) {
        existing.sources.push({ header, transforms: defaults });
        existing.merge ??= "first_non_empty";
      } else {
        next.targets[targetKey] = { sources: [{ header, transforms: defaults }] };
      }
    }
    setMapping(next);
  };

  const setMerge = (targetKey: string, merge: MergeStrategy) => {
    const next = { ...mapping, targets: { ...mapping.targets, [targetKey]: { ...mapping.targets[targetKey], merge } } };
    setMapping(next);
  };

  return (
    <Card className="p-5 space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="font-medium">Spalten zuordnen</h3>
        <Badge variant="secondary">{headers.length} Spalten · {preview.length} Vorschau-Zeilen</Badge>
      </div>

      <div className="grid sm:grid-cols-2 gap-3">
        <div>
          <Label>Duplikat-Match</Label>
          <Select value={dedupe.matchKey} onValueChange={(v) => setDedupe({ ...dedupe, matchKey: v as Dedupe["matchKey"] })}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="email">E-Mail</SelectItem>
              <SelectItem value="phone">Telefon (normalisiert)</SelectItem>
              <SelectItem value="external_id">Externe ID</SelectItem>
              <SelectItem value="name_company">Name + Firma</SelectItem>
              <SelectItem value="none">Kein Match — immer neu anlegen</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label>Bei Treffer</Label>
          <Select value={dedupe.conflict} onValueChange={(v) => setDedupe({ ...dedupe, conflict: v as Dedupe["conflict"] })}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="skip">Überspringen</SelectItem>
              <SelectItem value="update_fill">Nur leere Felder füllen</SelectItem>
              <SelectItem value="update_overwrite">Bestehende Werte überschreiben</SelectItem>
              <SelectItem value="create_new">Neu anlegen (Duplikat zulassen)</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="rounded-md border overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Quellspalte</TableHead>
              <TableHead>Beispiele</TableHead>
              <TableHead>Zielfeld</TableHead>
              <TableHead>Aktion</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {headers.map((h) => {
              const cur = headerToTarget[h]?.key ?? (mapping.ignored.includes(h) ? "__ignore__" : "__ignore__");
              const samples = preview.slice(0, 3).map((r) => r[h]).filter(Boolean).slice(0, 3).join(" · ") || "—";
              const merged = cur !== "__ignore__" && (mapping.targets[cur]?.sources.length ?? 0) > 1;
              return (
                <TableRow key={h}>
                  <TableCell className="font-medium">{h}</TableCell>
                  <TableCell className="text-xs text-muted-foreground max-w-[220px] truncate" title={samples}>{samples}</TableCell>
                  <TableCell>
                    <Select value={cur} onValueChange={(v) => setHeaderTarget(h, v === "__ignore__" ? null : v)}>
                      <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__ignore__">— ignorieren —</SelectItem>
                        {targetFields.map((f) => (
                          <SelectItem key={f.key} value={f.key}>{f.label} ({f.key})</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {merged && (
                      <div className="mt-1 flex items-center gap-1">
                        <span className="text-[10px] text-muted-foreground">Merge:</span>
                        <Select value={mapping.targets[cur].merge ?? "first_non_empty"} onValueChange={(v) => setMerge(cur, v as MergeStrategy)}>
                          <SelectTrigger className="h-6 text-[11px] w-[160px]"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="first_non_empty">Erster Wert (nicht leer)</SelectItem>
                            <SelectItem value="concat">Verbinden (mit Leerzeichen)</SelectItem>
                            <SelectItem value="array_append">Liste (mit | trennen)</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    )}
                  </TableCell>
                  <TableCell>
                    {cur === "__ignore__" && (
                      <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => onPropose(h)}>
                        <Plus className="h-3 w-3 mr-1" /> Als Custom-Feld vorschlagen
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>

      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onCancel} disabled={busy}><X className="h-4 w-4 mr-1" />Abbrechen</Button>
        <Button onClick={onRun} disabled={busy || Object.keys(mapping.targets).length === 0}>
          <ArrowRight className="h-4 w-4 mr-1" /> {busy ? "Importiere …" : "Import starten"}
        </Button>
      </div>
    </Card>
  );
}

// ─── Jobs list ────────────────────────────────────────────────────────
function JobsList({ orgId }: { orgId: string }) {
  const list = useServerFn(listImportJobs);
  const rollback = useServerFn(rollbackImportJob);
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ["import-jobs", orgId], queryFn: () => list({ data: { organizationId: orgId } }) });
  const rb = useMutation({
    mutationFn: (jobId: string) => rollback({ data: { organizationId: orgId, jobId } }),
    onSuccess: (res) => { toast.success(`${res.rolledBack} Datensätze zurückgerollt`); qc.invalidateQueries({ queryKey: ["import-jobs"] }); },
    onError: (e) => toast.error((e as Error).message),
  });
  if (isLoading) return <Card className="p-4 text-sm text-muted-foreground">Lade Import-Historie …</Card>;
  if (!data?.length) return null;
  return (
    <Card className="p-5 space-y-3">
      <h3 className="font-medium">Import-Historie</h3>
      <div className="rounded-md border overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Datei</TableHead>
              <TableHead>Entität</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Ergebnis</TableHead>
              <TableHead>Datum</TableHead>
              <TableHead></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.map((j: any) => (
              <TableRow key={j.id}>
                <TableCell className="text-xs">{j.source_filename ?? "—"}</TableCell>
                <TableCell><Badge variant="outline">{j.entity}</Badge></TableCell>
                <TableCell><Badge variant={j.status === "completed" ? "default" : j.status === "failed" ? "destructive" : "secondary"}>{j.status}</Badge></TableCell>
                <TableCell className="text-xs">{j.inserted_rows} neu · {j.updated_rows} upd · {j.error_rows} err</TableCell>
                <TableCell className="text-xs text-muted-foreground">{new Date(j.created_at).toLocaleString("de-DE")}</TableCell>
                <TableCell>
                  {j.status === "completed" && (
                    <Button size="sm" variant="ghost" disabled={rb.isPending} onClick={() => { if (confirm("Diesen Import zurückrollen? Eingefügte Datensätze werden gelöscht.")) rb.mutate(j.id); }}>
                      <RotateCcw className="h-3 w-3 mr-1" /> Rollback
                    </Button>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </Card>
  );
}

// ─── Export ───────────────────────────────────────────────────────────
function ExportPanel({ orgId }: { orgId: string }) {
  const exp = useServerFn(exportEntity);
  const [busy, setBusy] = useState<string | null>(null);
  const run = async (entity: ImportEntity, format: "csv" | "xlsx") => {
    setBusy(`${entity}-${format}`);
    try {
      const res = await exp({ data: { organizationId: orgId, entity, format } });
      const bin = atob(res.base64);
      const u8 = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
      const blob = new Blob([u8], { type: res.mime });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a"); a.href = url; a.download = res.filename; a.click();
      URL.revokeObjectURL(url);
      toast.success(`${res.rows} Datensätze exportiert`);
    } catch (e) {
      toast.error((e as Error).message);
    } finally { setBusy(null); }
  };

  const supported: ImportEntity[] = ["leads", "deals"];
  return (
    <Card className="p-5 space-y-4">
      <div className="flex items-center gap-2">
        <FileSpreadsheet className="h-5 w-5 text-primary" />
        <h3 className="font-medium">Voll-Export pro Entität</h3>
      </div>
      <p className="text-xs text-muted-foreground">CSV ist Excel-kompatibel (BOM + Semikolon, DE). XLSX als Tabellenkalkulation.</p>
      <div className="grid sm:grid-cols-2 gap-3">
        {(Object.entries(EXPORT_ENTITY_LABEL) as [ImportEntity, string][]).map(([k, label]) => {
          const ready = supported.includes(k);
          return (
            <div key={k} className="rounded-md border p-3 flex items-center justify-between gap-2">
              <div>
                <div className="text-sm font-medium">{label}</div>
                <div className="text-[11px] text-muted-foreground">{ready ? "Bereit" : "In Vorbereitung"}</div>
              </div>
              <div className="flex gap-1">
                <Button size="sm" variant="outline" disabled={!ready || busy === `${k}-csv`} onClick={() => run(k, "csv")}>
                  <Download className="h-3 w-3 mr-1" />CSV
                </Button>
                <Button size="sm" variant="outline" disabled={!ready || busy === `${k}-xlsx`} onClick={() => run(k, "xlsx")}>
                  <Download className="h-3 w-3 mr-1" />XLSX
                </Button>
              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}
