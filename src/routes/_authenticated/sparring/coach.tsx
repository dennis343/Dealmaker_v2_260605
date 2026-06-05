import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  fetchTeamPotentiale,
  assignTrainingPlanFromPotentiale,
} from "@/lib/sparring.functions";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { ModuleExplainer } from "@/components/ModuleExplainer";
import { Users, Loader2, Sparkles, ArrowRight, ShieldAlert } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/sparring/coach")({
  component: CoachPage,
  head: () => ({
    meta: [
      { title: "Coach-Dashboard · Sparring" },
      {
        name: "description",
        content:
          "Top-5-Potentiale pro Team-Mitglied aus echten Calls und Drills — Trainingsplan direkt zuweisen.",
      },
    ],
  }),
});

type Member = {
  userId: string;
  name: string;
  email: string | null;
  callsCount: number;
  callAvg: number;
  drillsCount: number;
  drillAvg: number;
  potentiale: { text: string; count: number }[];
};

function CoachPage() {
  const fetchTeam = useServerFn(fetchTeamPotentiale);
  const assign = useServerFn(assignTrainingPlanFromPotentiale);

  const [days, setDays] = useState(30);
  const [loading, setLoading] = useState(false);
  const [forbidden, setForbidden] = useState(false);
  const [members, setMembers] = useState<Member[]>([]);
  const [assigningId, setAssigningId] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setForbidden(false);
    fetchTeam({ data: { days, perUserTopN: 5 } })
      .then((r) => { if (!cancelled) setMembers(r.members as Member[]); })
      .catch((e: any) => {
        if (cancelled) return;
        if ((e?.message ?? "").includes("Coaches")) setForbidden(true);
        else toast.error("Konnte Team-Potentiale nicht laden: " + (e?.message ?? "Fehler"));
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [days, fetchTeam]);

  const handleAssign = async (m: Member) => {
    if (m.potentiale.length === 0) {
      toast.error("Keine Potentiale erkannt — noch nicht genug Calls / Drills.");
      return;
    }
    setAssigningId(m.userId);
    try {
      const r = await assign({
        data: {
          targetUserId: m.userId,
          potentiale: m.potentiale,
          note: notes[m.userId]?.trim() || undefined,
        },
      });
      toast.success(`Trainingsplan an ${m.name} zugewiesen (${r.seedIds.length} Runden).`);
      setNotes((p) => ({ ...p, [m.userId]: "" }));
    } catch (e: any) {
      toast.error("Zuweisung fehlgeschlagen: " + (e?.message ?? "Fehler"));
    } finally {
      setAssigningId(null);
    }
  };

  if (forbidden) {
    return (
      <div className="mx-auto w-full px-4 sm:px-6 max-w-2xl py-10">
        <Card className="p-8 text-center space-y-3">
          <ShieldAlert className="h-10 w-10 mx-auto text-amber-500" />
          <h1 className="text-xl font-semibold">Coach-Zugang erforderlich</h1>
          <p className="text-sm text-muted-foreground">
            Das Coach-Dashboard ist nur für <strong>Super Admin</strong>, <strong>Admin</strong> oder <strong>Sales Manager</strong> sichtbar.
          </p>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full px-4 sm:px-6 max-w-6xl py-6 space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold flex items-center gap-2">
            <Users className="h-6 w-6 text-primary" />
            Coach-Dashboard
          </h1>
          <p className="text-sm text-muted-foreground mt-1 max-w-2xl">
            Top-5-Potentiale pro Team-Mitglied – aus echten Calls und Drill-Versuchen.
            Mit einem Klick wird ein gezielter Trainingsplan zugewiesen.
          </p>
        </div>
        <Link to="/sparring/analytics">
          <Button variant="outline" size="sm">
            Eigene Analytics <ArrowRight className="h-4 w-4 ml-1" />
          </Button>
        </Link>
      </div>

      <ModuleExplainer
        title="So funktioniert das Coach-Dashboard"
        intro="Das Dashboard aggregiert für jedes aktive Team-Mitglied die wiederkehrenden Verbesserungs-Hinweise aus echten Calls (overall_score, weaknesses, coaching_tips) und Drill-Versuchen. Die Top-5 sind das, woran realistisch gearbeitet werden sollte – nicht ‚Schwächen', sondern konkrete Hebel."
        benefits={[
          "Fairer Blick: Potentiale statt Defizite – die gleiche Basis wie der Drill-Coach",
          "1-Klick-Trainingsplan: die Top-5 werden als Einwand-Drills für das Mitglied gestartet",
          "Notiz pro Zuweisung: kontextueller Coaching-Hinweis landet beim Mitglied",
          "Trennung der Skalen: Drill-Ø und Real-Call-Ø nebeneinander sichtbar",
        ]}
        sections={[
          {
            title: "Begriffe",
            items: [
              { label: "Potential", description: "Häufig wiederkehrender Coaching-Hinweis aus Calls/Drills.", tone: "good" },
              { label: "Real-Call-Ø", description: "Durchschnittlicher overall_score aus echten Gesprächen im Zeitraum." },
              { label: "Drill-Ø", description: "Durchschnitt der Drill-Versuche im Zeitraum." },
              { label: "Trainingsplan", description: "Top-5 werden in die Org-Einwand-Bibliothek übernommen und als Drill-Aufgabe zugewiesen." },
            ],
          },
        ]}
        footnote="Nur Coaches (Super Admin, Admin, Sales Manager) sehen diese Seite. Datenzugriff ist RLS-konform org-scoped."
      />

      <div className="flex rounded-md border bg-card overflow-hidden w-fit">
        {[7, 30, 90].map((d) => (
          <button
            key={d}
            onClick={() => setDays(d)}
            className={`px-3 py-1.5 text-sm transition-colors ${days === d ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}
          >
            {d} Tage
          </button>
        ))}
      </div>

      {loading ? (
        <Card className="p-10 flex items-center justify-center text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin mr-2" /> Lade Team-Potentiale …
        </Card>
      ) : members.length === 0 ? (
        <Card className="p-10 text-center text-sm text-muted-foreground">
          Noch keine Daten — sobald Mitglieder echte Calls führen oder Drills üben, erscheinen die Potentiale hier.
        </Card>
      ) : (
        <div className="space-y-4">
          {members.map((m) => (
            <Card key={m.userId} className="p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="font-medium">{m.name}</div>
                  {m.email && <div className="text-xs text-muted-foreground">{m.email}</div>}
                </div>
                <div className="flex flex-wrap gap-2">
                  <Badge variant="outline">{m.callsCount} Calls · Ø {m.callAvg}/100</Badge>
                  <Badge variant="outline">{m.drillsCount} Drills · Ø {m.drillAvg}/100</Badge>
                </div>
              </div>

              {m.potentiale.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Noch nicht genug wiederkehrende Hinweise erkannt — mehr Calls / Drills nötig.
                </p>
              ) : (
                <>
                  <div>
                    <div className="text-xs font-medium text-muted-foreground mb-2">Top 5 Potentiale</div>
                    <ul className="space-y-1.5">
                      {m.potentiale.map((p, i) => (
                        <li key={i} className="flex items-start justify-between gap-3 text-sm">
                          <span className="flex-1">
                            <span className="text-muted-foreground mr-1">#{i + 1}</span>
                            {p.text}
                          </span>
                          <Badge variant="secondary">{p.count}×</Badge>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className="space-y-2">
                    <Textarea
                      placeholder={`Optionale Coaching-Notiz für ${m.name} …`}
                      value={notes[m.userId] ?? ""}
                      onChange={(e) => setNotes((p) => ({ ...p, [m.userId]: e.target.value.slice(0, 500) }))}
                      rows={2}
                    />
                    <div className="flex justify-end">
                      <Button
                        size="sm"
                        onClick={() => handleAssign(m)}
                        disabled={assigningId === m.userId}
                      >
                        {assigningId === m.userId ? (
                          <><Loader2 className="h-4 w-4 mr-1.5 animate-spin" />Plan wird zugewiesen …</>
                        ) : (
                          <><Sparkles className="h-4 w-4 mr-1.5" />Trainingsplan zuweisen (Top 5)</>
                        )}
                      </Button>
                    </div>
                  </div>
                </>
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
