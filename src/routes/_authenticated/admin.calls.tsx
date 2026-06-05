import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import {
  listRecordingPolicies, upsertRecordingPolicy, deleteRecordingPolicy,
} from "@/lib/calls.functions";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/admin/calls")({
  component: AdminCallsPage,
  head: () => ({ meta: [{ title: "Call-Coach – Einstellungen" }] }),
});

function AdminCallsPage() {
  const fetchList = useServerFn(listRecordingPolicies);
  const upsert = useServerFn(upsertRecordingPolicy);
  const del = useServerFn(deleteRecordingPolicy);
  const qc = useQueryClient();
  const [mode, setMode] = useState<"off" | "optional" | "required">("required");
  const [consent, setConsent] = useState(true);
  const [saving, setSaving] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ["recording-policies"],
    queryFn: () => fetchList(),
  });

  // Hydrate form from the existing default (org-wide) rule so the user sees
  // the current state and a save behaves as an edit.
  const defaultPolicy = (data?.policies ?? []).find(
    (p: any) => p.lead_source_id === null && p.pipeline_id === null,
  );
  useEffect(() => {
    if (defaultPolicy) {
      setMode(defaultPolicy.mode);
      setConsent(!!defaultPolicy.consent_required_for_analysis);
    }
  }, [defaultPolicy?.id, defaultPolicy?.mode, defaultPolicy?.consent_required_for_analysis]);

  const refresh = () => qc.invalidateQueries({ queryKey: ["recording-policies"] });

  return (
    <div className="p-6 max-w-4xl mx-auto space-y-6">
      <div>
        <h1 className="font-serif text-2xl">Call-Coach — Aufnahme-Regeln</h1>
        <p className="text-sm text-muted-foreground">
          Definiere pro Lead-Quelle oder Pipeline, ob aufgezeichnet werden darf.
          Analyse erfordert immer eine separate Einwilligung des Kontakts.
        </p>
      </div>

      <Card className="p-4 space-y-4">
        <h2 className="font-medium">
          {defaultPolicy ? "Standard-Regel bearbeiten" : "Standard-Regel hinzufügen"}
        </h2>
        {isLoading ? (
          <p className="text-xs text-muted-foreground">Lade aktuelle Einstellungen …</p>
        ) : (
          <div className="grid sm:grid-cols-3 gap-3 items-end">
            <div className="space-y-1">
              <label className="text-xs text-muted-foreground">Aufnahme-Modus</label>
              <Select value={mode} onValueChange={(v) => setMode(v as any)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="off">Aus</SelectItem>
                  <SelectItem value="optional">Optional</SelectItem>
                  <SelectItem value="required">Pflicht</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-center gap-2">
              <Switch checked={consent} onCheckedChange={setConsent} id="consent" />
              <label htmlFor="consent" className="text-sm">Einwilligung für Analyse erforderlich</label>
            </div>
            <Button
              disabled={saving}
              onClick={async () => {
                setSaving(true);
                try {
                  await upsert({
                    data: {
                      id: defaultPolicy?.id,
                      mode,
                      consentRequiredForAnalysis: consent,
                      leadSourceId: null,
                      pipelineId: null,
                    },
                  });
                  toast.success("Regel gespeichert");
                  await refresh();
                } catch (e: any) {
                  const msg = String(e?.message ?? "");
                  if (e?.status === 401 || /unauthor/i.test(msg)) {
                    toast.error("Sitzung abgelaufen. Bitte erneut anmelden.");
                  } else if (e?.status === 403 || /forbidden/i.test(msg)) {
                    toast.error("Keine Berechtigung, Aufnahme-Regeln zu ändern.");
                  } else {
                    toast.error(msg || "Speichern fehlgeschlagen");
                  }
                } finally { setSaving(false); }
              }}
            >{saving ? "Speichere …" : "Speichern"}</Button>
          </div>
        )}
      </Card>

      <Card>
        <div className="p-4 border-b font-medium">Bestehende Regeln</div>
        <div className="divide-y">
          {isLoading && (
            <div className="p-4 text-sm text-muted-foreground">Wird geladen …</div>
          )}
          {!isLoading && (data?.policies ?? []).length === 0 && (
            <div className="p-4 text-sm text-muted-foreground">Noch keine Regeln definiert.</div>
          )}
          {data?.policies?.map((p: any) => (
            <div key={p.id} className="flex items-center justify-between gap-4 p-4">
              <div className="text-sm">
                <div className="font-medium">
                  {p.lead_source_id ? `Lead-Quelle ${p.lead_source_id.slice(0, 8)}` :
                   p.pipeline_id ? `Pipeline ${p.pipeline_id.slice(0, 8)}` : "Org-weit (Default)"}
                </div>
                <div className="text-xs text-muted-foreground">
                  Modus: <strong>{p.mode}</strong> · Analyse-Consent: {p.consent_required_for_analysis ? "ja" : "nein"}
                </div>
              </div>
              <Button variant="ghost" size="sm" onClick={async () => {
                if (!confirm("Regel löschen?")) return;
                await del({ data: { id: p.id } });
                refresh();
              }}>
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
