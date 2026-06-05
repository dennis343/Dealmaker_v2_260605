import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  fetchDrillSet,
  transcribeDrillAudio,
  evaluateAndStoreDrillAttempt,
  listMyAssignedPlans,
  updateAssignedPlanStatus,
} from "@/lib/sparring.functions";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Mic, Square, Loader2, ArrowRight, Trophy, RotateCcw, Sparkles, ClipboardList } from "lucide-react";
import { toast } from "sonner";
import { ModuleExplainer } from "@/components/ModuleExplainer";

export const Route = createFileRoute("/_authenticated/sparring/drill")({
  component: DrillPage,
  validateSearch: (s: Record<string, unknown>) => {
    const uuidRe = /^[0-9a-f-]{36}$/i;
    const seeds =
      typeof s.seeds === "string"
        ? s.seeds.split(",").map((x) => x.trim()).filter((x) => uuidRe.test(x)).slice(0, 10)
        : undefined;
    return {
      seed: typeof s.seed === "string" && uuidRe.test(s.seed) ? s.seed : undefined,
      seeds: seeds && seeds.length > 0 ? seeds : undefined,
    };
  },
  head: () => ({
    meta: [
      { title: "Einwand-Drill · Sparring" },
      {
        name: "description",
        content:
          "Trainiere Einwandbehandlung per Sprache: der Drill spielt typische Kundeneinwände vor, du antwortest, die KI bewertet konkret.",
      },
    ],
  }),
});

type Obj = {
  id: string;
  text: string;
  category: string;
  difficulty: number;
  ideal_response_structure: string;
  example_response: string | null;
};
type Result = { score: number; strengths: string[]; improvements: string[]; nextStepTip: string | null };

function DrillPage() {
  const fetchSet = useServerFn(fetchDrillSet);
  const transcribe = useServerFn(transcribeDrillAudio);
  const evaluate = useServerFn(evaluateAndStoreDrillAttempt);
  const listPlans = useServerFn(listMyAssignedPlans);
  const updatePlan = useServerFn(updateAssignedPlanStatus);
  const navigate = useNavigate();
  const { seed, seeds } = Route.useSearch();

  const [objections, setObjections] = useState<Obj[]>([]);
  const [idx, setIdx] = useState(0);
  const [loadingSet, setLoadingSet] = useState(false);
  const [recording, setRecording] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [currentResult, setCurrentResult] = useState<(Result & { transcript: string }) | null>(null);
  const [history, setHistory] = useState<{ objection: string; score: number }[]>([]);
  const [plans, setPlans] = useState<{ id: string; seed_ids: string[]; potentiale: { text: string; count: number }[]; note: string | null; status: string }[]>([]);
  const [activePlanId, setActivePlanId] = useState<string | null>(null);

  const mediaRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    listPlans({ data: {} })
      .then((r) => setPlans((r.plans ?? []) as any))
      .catch(() => {});
  }, [listPlans]);

  const startAssignedPlan = async (planId: string, seedIds: string[]) => {
    setActivePlanId(planId);
    try {
      await updatePlan({ data: { planId, status: "started" } });
    } catch {}
    navigate({ to: "/sparring/drill", search: { seeds: seedIds.join(",") } as any });
  };

  const dismissPlan = async (planId: string) => {
    try {
      await updatePlan({ data: { planId, status: "dismissed" } });
      setPlans((p) => p.filter((x) => x.id !== planId));
    } catch (e: any) {
      toast.error("Konnte Plan nicht verwerfen: " + (e?.message ?? "Fehler"));
    }
  };

  const loadSet = async () => {
    setLoadingSet(true);
    setIdx(0);
    setCurrentResult(null);
    setHistory([]);
    try {
      const count = seeds && seeds.length > 0 ? Math.max(5, seeds.length) : 8;
      const r = await fetchSet({ data: { count, seedId: seed, seedIds: seeds } });
      setObjections((r.objections ?? []) as Obj[]);
      if (seeds && seeds.length > 0) {
        toast.success(`Trainingsplan aus ${seeds.length} Real-Call-Einwänden geladen.`);
      } else if (seed) {
        toast.success("Real-Call-Einwand wurde als erste Runde geladen.");
      }
    } catch (e: any) {
      toast.error("Konnte Drill-Set nicht laden: " + (e?.message ?? "Fehler"));
    } finally {
      setLoadingSet(false);
    }
  };

  useEffect(() => {
    loadSet();
    return () => {
      streamRef.current?.getTracks().forEach((t) => t.stop());
      try { speechSynthesis.cancel(); } catch {}
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seed, seeds?.join(",")]);


  // TTS: Einwand vorlesen, sobald ein neuer Index aktiv wird
  useEffect(() => {
    const obj = objections[idx];
    if (!obj) return;
    try {
      const u = new SpeechSynthesisUtterance(obj.text);
      u.lang = "de-DE";
      u.rate = 1;
      speechSynthesis.cancel();
      speechSynthesis.speak(u);
    } catch {}
  }, [idx, objections]);

  const startRec = async () => {
    if (processing) return;
    setCurrentResult(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const rec = new MediaRecorder(stream, { mimeType: "audio/webm" });
      chunksRef.current = [];
      rec.ondataavailable = (e) => { if (e.data.size > 0) chunksRef.current.push(e.data); };
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
        const blob = new Blob(chunksRef.current, { type: "audio/webm" });
        if (blob.size < 800) {
          toast.error("Aufnahme zu kurz.");
          return;
        }
        await handleTranscribeAndScore(blob);
      };
      rec.start();
      mediaRef.current = rec;
      setRecording(true);
    } catch (e: any) {
      toast.error("Mikrofon-Zugriff nicht möglich: " + (e?.message ?? "Fehler"));
    }
  };

  const stopRec = () => {
    if (!recording) return;
    mediaRef.current?.stop();
    setRecording(false);
  };

  const handleTranscribeAndScore = async (blob: Blob) => {
    setProcessing(true);
    try {
      const audioBase64 = await blobToBase64(blob);
      const tr = await transcribe({ data: { audioBase64, mimeType: "audio/webm" } });
      if ("error" in tr && tr.error) { toast.error(tr.error); return; }
      const text = (tr as { text: string }).text?.trim() ?? "";
      if (!text) { toast.error("Konnte nichts transkribieren."); return; }

      const obj = objections[idx];
      if (!obj) return;
      const ev = await evaluate({ data: { objectionId: obj.id, userAnswer: text } });
      if ("error" in ev && ev.error) { toast.error(ev.error); return; }
      const r = (ev as { result: Result }).result;
      setCurrentResult({ ...r, transcript: text });
      setHistory((p) => [...p, { objection: obj.text, score: r.score }]);
    } catch (e: any) {
      toast.error("Verarbeitung fehlgeschlagen: " + (e?.message ?? "Fehler"));
    } finally {
      setProcessing(false);
    }
  };

  const next = () => {
    setCurrentResult(null);
    setIdx((i) => i + 1);
  };

  const current = objections[idx];
  const done = !loadingSet && objections.length > 0 && idx >= objections.length;
  const avg = history.length > 0
    ? Math.round(history.reduce((a, b) => a + b.score, 0) / history.length)
    : 0;

  // Mark active plan completed once user finishes the drill
  useEffect(() => {
    if (done && activePlanId) {
      updatePlan({ data: { planId: activePlanId, status: "completed" } })
        .catch(() => {})
        .finally(() => {
          setPlans((p) => p.filter((x) => x.id !== activePlanId));
          setActivePlanId(null);
        });
    }
  }, [done, activePlanId, updatePlan]);

  const pendingPlans = plans.filter((p) => p.status === "pending" || p.status === "started");

  return (
    <div className="p-4 md:p-8 max-w-3xl mx-auto space-y-4">
      <header className="space-y-1">
        <h1 className="text-2xl md:text-3xl font-bold">Einwand-Drill</h1>
        <p className="text-sm text-muted-foreground">
          Höre den Einwand, drücke Aufnahme, antworte in 1–3 Sätzen. Die KI bewertet nach der 4-Schritt-Einwandbehandlung.
        </p>
      </header>

      <ModuleExplainer
        title="So funktioniert der Drill"
        intro={'Du bekommst echte Einwände aus deiner Org-Bibliothek (z. B. „zu teuer", „kein Budget", „kein Bedarf"). Drücke Aufnahme, sprich deine Antwort in 1–3 Sätzen, stoppe — die KI bewertet auf 0–100 nach der 4-Schritt-Einwandbehandlung und liefert Stärken + Verbesserungen. Alle Versuche fließen in die Drill-Analytics ein.'}
        benefits={[
          "Sehr kurze Übungseinheiten (10–15 Min) mit messbarem Fortschritt",
          "Gleiche 0–100 Skala wie Real-Calls — vergleichbar in Drill-Analytics",
          "Wiederkehrende Schwächen werden automatisch zu Coaching-Hinweisen aggregiert",
          "Schwierigkeit & Kategorie kommen aus deiner Einwand-Bibliothek (Org-spezifisch)",
        ]}
        sections={[
          {
            title: "4-Schritt-Einwandbehandlung (Bewertungsmaßstab)",
            items: [
              { label: "1. Anerkennen", description: "Einwand nicht abwehren, sondern aufnehmen.", tone: "good" },
              { label: "2. Verstehen", description: "Rückfrage stellen, echte Ursache klären." },
              { label: "3. Umrahmen", description: "Perspektive verschieben, Wert verankern." },
              { label: "4. Abschließen", description: "Konkreten nächsten Schritt vorschlagen.", tone: "good" },
            ],
          },
        ]}
        footnote="Tipp: Bewusst nur 1–3 Sätze sprechen — Kürze + Klarheit werden hoch bewertet, lange Monologe werden abgewertet."
      />

      {pendingPlans.length > 0 && (
        <Card className="p-4 border-primary/40 bg-primary/5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-medium text-primary">
            <ClipboardList className="h-4 w-4" />
            {pendingPlans.length === 1
              ? "Trainingsplan von deinem Coach"
              : `${pendingPlans.length} Trainingspläne von deinem Coach`}
          </div>
          {pendingPlans.map((p) => (
            <div key={p.id} className="rounded-md border bg-card p-3 space-y-2">
              <div className="text-xs text-muted-foreground">
                {p.seed_ids.length} Drill-Runden · Status: {p.status === "started" ? "in Bearbeitung" : "neu"}
              </div>
              {p.potentiale.length > 0 && (
                <ul className="text-sm list-disc pl-5 space-y-0.5">
                  {p.potentiale.slice(0, 5).map((it, i) => (
                    <li key={i}>{it.text}</li>
                  ))}
                </ul>
              )}
              {p.note && (
                <div className="text-sm italic text-muted-foreground">Notiz: „{p.note}"</div>
              )}
              <div className="flex flex-wrap gap-2 justify-end">
                <Button variant="ghost" size="sm" onClick={() => dismissPlan(p.id)}>
                  Verwerfen
                </Button>
                <Button size="sm" onClick={() => startAssignedPlan(p.id, p.seed_ids)}>
                  <Sparkles className="h-4 w-4 mr-1.5" /> Plan jetzt starten
                </Button>
              </div>
            </div>
          ))}
        </Card>
      )}




      {loadingSet && (
        <Card className="p-10 text-center text-sm text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin mx-auto mb-2" /> Drill wird geladen …
        </Card>
      )}

      {!loadingSet && objections.length === 0 && (
        <Card className="p-10 text-center space-y-3">
          <p className="text-sm">Keine Einwände in der Bibliothek gefunden.</p>
          <Button onClick={loadSet} variant="outline"><RotateCcw className="h-4 w-4 mr-2" />Erneut laden</Button>
        </Card>
      )}

      {!loadingSet && !done && current && (
        <Card className="p-5 space-y-4">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Badge variant="outline">Runde {idx + 1} / {objections.length}</Badge>
            <Badge variant="outline">{current.category}</Badge>
            <Badge variant="outline">Schwierigkeit {current.difficulty}/5</Badge>
          </div>
          <blockquote className="text-lg leading-snug border-l-4 border-primary/60 pl-3 italic">
            „{current.text}"
          </blockquote>

          {!currentResult && (
            <div className="flex items-center gap-3">
              {!recording ? (
                <Button onClick={startRec} disabled={processing} size="lg">
                  {processing ? (
                    <><Loader2 className="h-4 w-4 mr-2 animate-spin" />Verarbeite …</>
                  ) : (
                    <><Mic className="h-4 w-4 mr-2" />Antwort aufnehmen</>
                  )}
                </Button>
              ) : (
                <Button onClick={stopRec} size="lg" variant="destructive">
                  <Square className="h-4 w-4 mr-2" />Stop & Bewerten
                </Button>
              )}
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  try {
                    const u = new SpeechSynthesisUtterance(current.text);
                    u.lang = "de-DE";
                    speechSynthesis.cancel();
                    speechSynthesis.speak(u);
                  } catch {}
                }}
              >
                Einwand erneut anhören
              </Button>
            </div>
          )}

          {currentResult && (
            <div className="space-y-3 rounded-md border p-3 bg-muted/30">
              <div className="flex items-center gap-3">
                <div
                  className={`text-3xl font-bold ${
                    currentResult.score >= 75
                      ? "text-emerald-600"
                      : currentResult.score >= 50
                        ? "text-amber-600"
                        : "text-red-600"
                  }`}
                >
                  {currentResult.score}
                </div>
                <div className="text-xs text-muted-foreground">/ 100</div>
              </div>
              <div className="text-xs text-muted-foreground">Deine Antwort: „{currentResult.transcript}"</div>

              {currentResult.strengths.length > 0 && (
                <div>
                  <div className="text-xs font-medium text-emerald-700 mb-1">Stark</div>
                  <ul className="text-sm list-disc pl-5 space-y-1">
                    {currentResult.strengths.map((s, i) => <li key={i}>{s}</li>)}
                  </ul>
                </div>
              )}
              {currentResult.improvements.length > 0 && (
                <div>
                  <div className="text-xs font-medium text-amber-700 mb-1">Verbesserung</div>
                  <ul className="text-sm list-disc pl-5 space-y-1">
                    {currentResult.improvements.map((s, i) => <li key={i}>{s}</li>)}
                  </ul>
                </div>
              )}
              {currentResult.nextStepTip && (
                <div className="text-sm">
                  <span className="font-medium">Nächster Schritt: </span>{currentResult.nextStepTip}
                </div>
              )}

              <details className="text-xs">
                <summary className="cursor-pointer text-muted-foreground">Ideal-Struktur ansehen</summary>
                <p className="mt-1 whitespace-pre-wrap">{current.ideal_response_structure}</p>
                {current.example_response && (
                  <p className="mt-2"><span className="font-medium">Beispielantwort: </span>{current.example_response}</p>
                )}
              </details>

              <div className="flex justify-end">
                <Button onClick={next}>
                  Nächste Runde <ArrowRight className="h-4 w-4 ml-2" />
                </Button>
              </div>
            </div>
          )}
        </Card>
      )}

      {done && (
        <Card className="p-6 text-center space-y-4">
          <Trophy className="h-10 w-10 mx-auto text-amber-500" />
          <h2 className="text-xl font-semibold">Drill abgeschlossen</h2>
          <p className="text-sm text-muted-foreground">
            Durchschnitt {avg} / 100 über {history.length} Runden.
          </p>
          <div className="flex gap-2 justify-center">
            <Button onClick={loadSet}><Sparkles className="h-4 w-4 mr-2" />Neues Set</Button>
            <Button asChild variant="outline"><Link to="/calls">Zu Live Coach</Link></Button>
          </div>
        </Card>
      )}

      {history.length > 0 && !done && (
        <Card className="p-3">
          <div className="text-xs text-muted-foreground mb-2">Bisherige Runden ({history.length})</div>
          <div className="flex flex-wrap gap-1">
            {history.map((h, i) => (
              <span
                key={i}
                className={`text-xs rounded-md border px-2 py-1 font-mono ${
                  h.score >= 75 ? "border-emerald-300 text-emerald-700" :
                  h.score >= 50 ? "border-amber-300 text-amber-700" :
                  "border-red-300 text-red-700"
                }`}
                title={h.objection}
              >
                #{i + 1}: {h.score}
              </span>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}

async function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => {
      const result = r.result as string;
      const i = result.indexOf(",");
      resolve(i >= 0 ? result.slice(i + 1) : result);
    };
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}
