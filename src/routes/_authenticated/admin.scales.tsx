// Admin: Bewertungs-Skalen verwalten — definiert systemweit, was Zahlen bedeuten.
import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Trash2, Plus, RotateCcw, Save } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/lib/auth";
import { useScoreScales, TONE_STYLES, TONE_LABEL, type ScoreBand, type ScoreTone, type ScoreScale } from "@/lib/score-scales";
import { ScaleBand } from "@/components/ScaleBand";

export const Route = createFileRoute("/_authenticated/admin/scales")({ component: ScalesAdmin });

const TONES: ScoreTone[] = ["poor", "neutral", "good", "excellent"];

function ScalesAdmin() {
  const { membership } = useAuth();
  const orgId = membership?.organization_id ?? null;
  const { data: scales, isLoading, refetch } = useScoreScales();
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const active = useMemo(
    () => scales?.find((s) => s.scale_key === (activeKey ?? scales?.[0]?.scale_key)) ?? null,
    [scales, activeKey],
  );

  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-serif text-2xl">Bewertungs-Skalen</h2>
        <p className="text-sm text-muted-foreground max-w-3xl">
          Lege fest, welcher Wert in deiner Organisation als kritisch (rot), neutral (grau), positiv (blau) oder sehr gut (grün) gilt.
          Diese Bänder erscheinen überall, wo Zahlen im System angezeigt werden — Lead-Score, Anruf-Wirkung, Termin-Quoten, Coaching-Wirkung etc.
        </p>
      </div>

      {isLoading && <Card className="p-4 text-sm text-muted-foreground">Lade Skalen …</Card>}
      {!isLoading && !scales?.length && (
        <Card className="p-4 text-sm text-muted-foreground">Keine Skalen vorhanden.</Card>
      )}

      {!!scales?.length && (
        <div className="grid md:grid-cols-[260px_1fr] gap-4">
          <Card className="p-2 h-fit">
            <div className="space-y-1">
              {scales.map((s) => {
                const isActive = (active?.scale_key ?? scales[0].scale_key) === s.scale_key;
                return (
                  <button
                    key={s.id}
                    onClick={() => setActiveKey(s.scale_key)}
                    className={`w-full text-left px-3 py-2 rounded-md text-sm transition ${
                      isActive ? "bg-muted font-medium" : "hover:bg-muted/50"
                    }`}
                  >
                    <div>{s.label}</div>
                    <div className="text-xs text-muted-foreground">
                      {s.min_value}–{s.max_value} {s.unit}
                    </div>
                  </button>
                );
              })}
            </div>
          </Card>

          {active && orgId && (
            <ScaleEditor key={active.id} scale={active} onSaved={() => refetch()} />
          )}
        </div>
      )}
    </div>
  );
}

function ScaleEditor({ scale, onSaved }: { scale: ScoreScale; onSaved: () => void }) {
  const qc = useQueryClient();
  const [label, setLabel] = useState(scale.label);
  const [description, setDescription] = useState(scale.description ?? "");
  const [unit, setUnit] = useState(scale.unit ?? "");
  const [minValue, setMinValue] = useState(String(scale.min_value));
  const [maxValue, setMaxValue] = useState(String(scale.max_value));
  const [direction, setDirection] = useState(scale.direction);
  const [bands, setBands] = useState<ScoreBand[]>(scale.bands ?? []);

  const updateBand = (i: number, patch: Partial<ScoreBand>) => {
    setBands((bs) => bs.map((b, idx) => (idx === i ? { ...b, ...patch } : b)));
  };
  const removeBand = (i: number) => setBands((bs) => bs.filter((_, idx) => idx !== i));
  const addBand = () => {
    const last = bands[bands.length - 1];
    setBands((bs) => [
      ...bs,
      {
        key: `band_${bs.length + 1}`,
        label: "Neues Band",
        min: last ? Number(last.max) + 1 : Number(minValue) || 0,
        max: Number(maxValue) || 100,
        tone: "neutral",
      },
    ]);
  };
  const sortBands = () => setBands((bs) => [...bs].sort((a, b) => a.min - b.min));

  const save = useMutation({
    mutationFn: async () => {
      const sorted = [...bands].sort((a, b) => a.min - b.min);
      const { error } = await supabase
        .from("score_scales" as any)
        .update({
          label,
          description: description || null,
          unit,
          min_value: Number(minValue),
          max_value: Number(maxValue),
          direction,
          bands: sorted,
          updated_at: new Date().toISOString(),
        })
        .eq("id", scale.id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Skala gespeichert");
      qc.invalidateQueries({ queryKey: ["score_scale"] });
      qc.invalidateQueries({ queryKey: ["score_scales"] });
      onSaved();
    },
    onError: (e: any) => toast.error(e.message ?? "Speichern fehlgeschlagen"),
  });

  const reset = () => {
    setLabel(scale.label);
    setDescription(scale.description ?? "");
    setUnit(scale.unit ?? "");
    setMinValue(String(scale.min_value));
    setMaxValue(String(scale.max_value));
    setDirection(scale.direction);
    setBands(scale.bands ?? []);
  };

  // Beispiel-Wert in der Mitte für Live-Vorschau
  const previewValue = Math.round((Number(minValue) + Number(maxValue)) / 2);

  return (
    <Card className="p-5 space-y-5">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h3 className="font-serif text-xl">{scale.label}</h3>
          <p className="text-xs text-muted-foreground font-mono">{scale.scale_key}</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={reset}>
            <RotateCcw className="h-4 w-4 mr-1.5" /> Verwerfen
          </Button>
          <Button size="sm" onClick={() => save.mutate()} disabled={save.isPending}>
            <Save className="h-4 w-4 mr-1.5" /> Speichern
          </Button>
        </div>
      </div>

      <div className="grid md:grid-cols-2 gap-3">
        <div>
          <Label>Anzeige-Name</Label>
          <Input value={label} onChange={(e) => setLabel(e.target.value)} />
        </div>
        <div>
          <Label>Einheit</Label>
          <Input value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="z. B. Punkte, %, €" />
        </div>
        <div className="md:col-span-2">
          <Label>Beschreibung</Label>
          <Input
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Wofür steht diese Skala? Wird im Tooltip angezeigt."
          />
        </div>
        <div>
          <Label>Min. Wert</Label>
          <Input type="number" value={minValue} onChange={(e) => setMinValue(e.target.value)} />
        </div>
        <div>
          <Label>Max. Wert</Label>
          <Input type="number" value={maxValue} onChange={(e) => setMaxValue(e.target.value)} />
        </div>
        <div className="md:col-span-2">
          <Label>Richtung</Label>
          <Select value={direction} onValueChange={(v) => setDirection(v as any)}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="higher_is_better">Höher = besser</SelectItem>
              <SelectItem value="lower_is_better">Niedriger = besser</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <Label>Bänder</Label>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={sortBands}>Sortieren</Button>
            <Button variant="outline" size="sm" onClick={addBand}><Plus className="h-3.5 w-3.5 mr-1" />Band</Button>
          </div>
        </div>
        <div className="space-y-2">
          {bands.map((b, i) => {
            const tone = TONE_STYLES[b.tone];
            return (
              <div key={i} className="grid grid-cols-12 gap-2 items-center p-2 rounded-md border">
                <div className={`col-span-1 h-8 rounded ${tone.bar}`} />
                <div className="col-span-3">
                  <Input value={b.label} onChange={(e) => updateBand(i, { label: e.target.value })} placeholder="Label" />
                </div>
                <div className="col-span-2">
                  <Input
                    type="number"
                    value={b.min}
                    onChange={(e) => updateBand(i, { min: Number(e.target.value) })}
                    placeholder="von"
                  />
                </div>
                <div className="col-span-2">
                  <Input
                    type="number"
                    value={b.max}
                    onChange={(e) => updateBand(i, { max: Number(e.target.value) })}
                    placeholder="bis"
                  />
                </div>
                <div className="col-span-3">
                  <Select value={b.tone} onValueChange={(v) => updateBand(i, { tone: v as ScoreTone })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {TONES.map((t) => (
                        <SelectItem key={t} value={t}>
                          <span className="inline-flex items-center gap-2">
                            <span className={`w-2 h-2 rounded-full ${TONE_STYLES[t].dot}`} />
                            {TONE_LABEL[t]}
                          </span>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="col-span-1 text-right">
                  <Button variant="ghost" size="icon" onClick={() => removeBand(i)}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            );
          })}
          {!bands.length && (
            <p className="text-xs text-muted-foreground py-4 text-center">
              Noch keine Bänder. Lege Bereiche an, damit Zahlen einen Bezugsrahmen bekommen.
            </p>
          )}
        </div>
      </div>

      <Card className="p-4 bg-muted/30">
        <div className="text-xs text-muted-foreground mb-2">Vorschau (Beispielwert {previewValue})</div>
        <div className="flex items-center gap-4 flex-wrap">
          <ScaleBand scaleKey={scale.scale_key} value={previewValue} variant="value" />
          <ScaleBand scaleKey={scale.scale_key} value={previewValue} variant="bar" />
        </div>
      </Card>
    </Card>
  );
}
