import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useState, useMemo } from "react";
import { ModuleExplainer } from "@/components/ModuleExplainer";

export const Route = createFileRoute("/_authenticated/controlling")({ component: Controlling });

const PERIODS = {
  "7d": { label: "Letzte 7 Tage", days: 7 },
  "30d": { label: "Letzte 30 Tage", days: 30 },
  "90d": { label: "Letzte 90 Tage", days: 90 },
} as const;

type Period = keyof typeof PERIODS;

interface UserStats {
  user_id: string | null;
  name: string;
  opening: number; setting: number; closing: number;
  reached: number; appointments: number; won: number; lost: number;
  total: number;
}

function pct(n: number, d: number) {
  if (!d) return "—";
  return `${Math.round((n / d) * 100)}%`;
}

function Controlling() {
  const [period, setPeriod] = useState<Period>("30d");
  const since = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - PERIODS[period].days);
    return d.toISOString();
  }, [period]);

  const { data, isLoading } = useQuery({
    queryKey: ["controlling", period],
    queryFn: async () => {
      const [callsRes, dealsRes, profilesRes] = await Promise.all([
        supabase.from("call_activities")
          .select("user_id, call_type, was_reached, appointment_scheduled, started_at")
          .gte("started_at", since)
          .limit(5000),
        supabase.from("deals")
          .select("id, won_at, lost_at, assigned_closer_id, assigned_setter_id")
          .or(`won_at.gte.${since},lost_at.gte.${since}`)
          .limit(5000),
        supabase.from("profiles").select("id, full_name, email"),
      ]);
      if (callsRes.error) throw callsRes.error;
      if (profilesRes.error) throw profilesRes.error;

      const profiles = new Map((profilesRes.data ?? []).map((p: any) => [p.id, p.full_name || p.email]));
      const stats = new Map<string, UserStats>();
      const ensure = (uid: string | null) => {
        const key = uid ?? "_unknown";
        if (!stats.has(key)) {
          stats.set(key, {
            user_id: uid, name: uid ? (profiles.get(uid) ?? "Unbekannt") : "— nicht zugewiesen —",
            opening: 0, setting: 0, closing: 0, reached: 0, appointments: 0, won: 0, lost: 0, total: 0,
          });
        }
        return stats.get(key)!;
      };

      for (const c of callsRes.data ?? []) {
        const s = ensure((c as any).user_id);
        s.total++;
        if ((c as any).call_type === "opening") s.opening++;
        else if ((c as any).call_type === "setting") s.setting++;
        else if ((c as any).call_type === "closing") s.closing++;
        if ((c as any).was_reached) s.reached++;
        if ((c as any).appointment_scheduled) s.appointments++;
      }
      for (const d of dealsRes.data ?? []) {
        if ((d as any).won_at) ensure((d as any).assigned_closer_id ?? (d as any).assigned_setter_id).won++;
        if ((d as any).lost_at) ensure((d as any).assigned_closer_id ?? (d as any).assigned_setter_id).lost++;
      }

      // Aggregate funnel
      const totals = { calls: 0, reached: 0, appointments: 0, won: 0 };
      for (const s of stats.values()) {
        totals.calls += s.total; totals.reached += s.reached;
        totals.appointments += s.appointments; totals.won += s.won;
      }
      return { rows: Array.from(stats.values()).sort((a, b) => b.total - a.total), totals };
    },
  });

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-7xl">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 sm:gap-4">
        <div>
          <h1 className="font-serif text-2xl sm:text-3xl">Sales-Controlling</h1>
          <p className="text-sm text-muted-foreground mt-1">Funnel & Quoten je Mitarbeiter ({PERIODS[period].label.toLowerCase()}).</p>
        </div>
        <Select value={period} onValueChange={(v) => setPeriod(v as Period)}>
          <SelectTrigger className="w-full sm:w-48"><SelectValue /></SelectTrigger>
          <SelectContent>
            {Object.entries(PERIODS).map(([k, v]) => <SelectItem key={k} value={k}>{v.label}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      <ModuleExplainer
        intro="Sales-Controlling vergleicht die Aktivität und Quoten deiner Mitarbeiter über einen Zeitraum hinweg. Du siehst, wer wie viele Calls macht, welche Erreich- und Abschlussquote sie erreichen — Schwächen werden früh sichtbar, Top-Performer sind als Vorbild identifizierbar."
        benefits={[
          "Faires, objektives Leistungsbild — gleiche Kennzahlen für alle",
          "Coaching-Ansätze datenbasiert: hohe Calls, niedrige Termin-Quote → Gesprächsführung",
          "Wirkung von Maßnahmen messbar (Vergleich 7 / 30 / 90 Tage)",
        ]}
        sections={[
          {
            title: "Berechnete Quoten",
            items: [
              { label: "Anrufe gesamt", description: "Alle ausgehenden Calls im Zeitraum." },
              { label: "Erreicht-Quote", description: "Erreicht ÷ Anrufe — Effizienz der Liste." },
              { label: "Termin-Quote", description: "Termine ÷ Erreicht — Qualität der Gespräche." },
              { label: "Mandats-Quote", description: "Gewonnen ÷ Termine — Closing-Stärke." },
              { label: "Aufgaben offen", description: "Offene To-dos pro Mitarbeiter." },
            ],
          },
        ]}
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KPI label="Anrufe gesamt" value={data?.totals.calls ?? 0} />
        <KPI label="Erreicht" value={data?.totals.reached ?? 0} sub={pct(data?.totals.reached ?? 0, data?.totals.calls ?? 0)} />
        <KPI label="Termine" value={data?.totals.appointments ?? 0} sub={pct(data?.totals.appointments ?? 0, data?.totals.reached ?? 0) + " / Erreicht"} />
        <KPI label="Mandate gewonnen" value={data?.totals.won ?? 0} sub={pct(data?.totals.won ?? 0, data?.totals.appointments ?? 0) + " / Termin"} />
      </div>

      <Card className="overflow-hidden">
        <div className="px-5 py-3 border-b"><h2 className="font-serif text-lg">Funnel je Mitarbeiter</h2></div>
        {isLoading ? (
          <div className="p-6 text-sm text-muted-foreground">Wird geladen …</div>
        ) : !data?.rows.length ? (
          <div className="p-6 text-sm text-muted-foreground">Im gewählten Zeitraum keine Aktivitäten erfasst.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[820px]">
              <thead className="bg-muted/40 text-xs uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="text-left px-4 py-2">Mitarbeiter</th>
                  <th className="text-right px-3 py-2">Opening</th>
                  <th className="text-right px-3 py-2">Setting</th>
                  <th className="text-right px-3 py-2">Closing</th>
                  <th className="text-right px-3 py-2">Erreichbar.</th>
                  <th className="text-right px-3 py-2">Term.-Quote</th>
                  <th className="text-right px-3 py-2">Termine</th>
                  <th className="text-right px-3 py-2">Gewonnen</th>
                  <th className="text-right px-3 py-2">Verloren</th>
                  <th className="text-right px-4 py-2">Abschluss-Q.</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {data.rows.map((r) => (
                  <tr key={r.user_id ?? "_"} className="hover:bg-muted/20">
                    <td className="px-4 py-2 font-medium">{r.name}</td>
                    <td className="text-right px-3 py-2">{r.opening}</td>
                    <td className="text-right px-3 py-2">{r.setting}</td>
                    <td className="text-right px-3 py-2">{r.closing}</td>
                    <td className="text-right px-3 py-2">{pct(r.reached, r.total)}</td>
                    <td className="text-right px-3 py-2">{pct(r.appointments, r.reached)}</td>
                    <td className="text-right px-3 py-2">{r.appointments}</td>
                    <td className="text-right px-3 py-2 text-emerald-700">{r.won}</td>
                    <td className="text-right px-3 py-2 text-muted-foreground">{r.lost}</td>
                    <td className="text-right px-4 py-2">{pct(r.won, r.appointments)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <p className="text-xs text-muted-foreground">
        Hinweis: Quoten basieren auf den im Zeitraum erfassten Anruf-Aktivitäten und gewonnenen/verlorenen Mandaten.
        Lead-Scoring (Phase 4) und Calendly-No-Show-Korrelation (Phase 5) erweitern diese Auswertung.
      </p>
    </div>
  );
}

function KPI({ label, value, sub }: { label: string; value: number | string; sub?: string }) {
  return (
    <Card className="p-5">
      <p className="text-xs uppercase tracking-wider text-muted-foreground">{label}</p>
      <p className="mt-2 font-serif text-3xl">{value}</p>
      {sub && <p className="mt-1 text-xs text-muted-foreground">{sub}</p>}
    </Card>
  );
}
