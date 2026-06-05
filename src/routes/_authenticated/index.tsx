import { createFileRoute, Link } from "@tanstack/react-router";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { ScoreBadge } from "@/components/ScoreBadge";
import { useAuth } from "@/lib/auth";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import {
  Phone, Flame, AlertTriangle, CheckSquare, TrendingUp, Trophy,
  Target, Zap, ArrowRight, CalendarClock, Users, Quote,
} from "lucide-react";
import { useMemo } from "react";
import { DueOutreachCallsCard } from "@/components/outreach/DueOutreachCallsCard";
import { KiHandoverCard } from "@/components/outreach/KiHandoverCard";
import { DashboardQuickActions } from "@/components/DashboardQuickActions";

export const Route = createFileRoute("/_authenticated/")({ component: Dashboard });

const QUOTES = [
  { text: "Verkaufen ist die Übertragung von Begeisterung.", author: "Dirk Kreuter" },
  { text: "Der nächste Anruf ist immer der wichtigste.", author: "Sales Mantra" },
  { text: "Wer fragt, der führt. Wer zuhört, der gewinnt.", author: "Dirk Kreuter" },
  { text: "Aktivität schlägt Talent. Jeden Tag.", author: "Sales Mantra" },
  { text: "Nein heißt: noch nicht genug Gründe geliefert.", author: "Dirk Kreuter" },
  { text: "Top-Verkäufer haben keinen besseren Tag, sie machen ihn.", author: "Sales Mantra" },
  { text: "Disziplin ist die Brücke zwischen Zielen und Ergebnissen.", author: "Dirk Kreuter" },
];

const DAILY_TARGETS = { calls: 40, conversations: 10, appointments: 3 };

function greeting() {
  const h = new Date().getHours();
  if (h < 11) return "Guten Morgen";
  if (h < 17) return "Pack es an";
  return "Endspurt";
}

function Dashboard() {
  const { user, membership } = useAuth();
  const userName = user?.email?.split("@")[0] ?? "Champion";

  const quote = useMemo(() => {
    const idx = new Date().getDate() % QUOTES.length;
    return QUOTES[idx];
  }, []);

  const today = useMemo(() => { const d = new Date(); d.setHours(0,0,0,0); return d; }, []);
  const monthStart = useMemo(() => { const d = new Date(); d.setDate(1); d.setHours(0,0,0,0); return d; }, []);

  const { data: kpi } = useQuery({
    queryKey: ["cockpit-kpi", user?.id],
    queryFn: async () => {
      const todayIso = today.toISOString();
      const monthIso = monthStart.toISOString();
      const nowIso = new Date().toISOString();
      const orgId = membership?.organization_id ?? null;
      const [leadsToday, hot, overdue, myTasks, callsToday, reachedToday, apptsToday, wonMonth, openValue] = await Promise.all([
        supabase.from("deals").select("id", { count: "exact", head: true }).gte("created_at", todayIso),
        supabase.from("deals").select("id", { count: "exact", head: true }).in("lead_score_label", ["hot", "critical"]).eq("status", "open"),
        supabase.from("tasks").select("id", { count: "exact", head: true }).eq("status", "open").lt("due_at", nowIso),
        supabase.from("tasks").select("id", { count: "exact", head: true }).eq("assigned_to", user?.id ?? "").eq("status", "open"),
        supabase.from("call_activities").select("id", { count: "exact", head: true }).gte("started_at", todayIso).eq("user_id", user?.id ?? ""),
        supabase.from("call_activities").select("id", { count: "exact", head: true }).gte("started_at", todayIso).eq("user_id", user?.id ?? "").eq("was_reached", true),
        supabase.from("deals").select("id", { count: "exact", head: true }).gte("calendly_event_start", todayIso).lt("calendly_event_start", new Date(today.getTime()+86400000).toISOString()),
        supabase.from("deals").select("id", { count: "exact", head: true }).eq("status", "won").gte("won_at", monthIso),
        orgId ? supabase.rpc("get_open_pipeline_value" as any, { _org_id: orgId }) : Promise.resolve({ data: 0 } as any),
      ]);
      const pipelineValue = Number((openValue as any).data ?? 0);
      return {
        leadsToday: leadsToday.count ?? 0,
        hot: hot.count ?? 0,
        overdue: overdue.count ?? 0,
        myTasks: myTasks.count ?? 0,
        callsToday: callsToday.count ?? 0,
        reachedToday: reachedToday.count ?? 0,
        apptsToday: apptsToday.count ?? 0,
        wonMonth: wonMonth.count ?? 0,
        pipelineValue,
      };
    },
  });

  const { data: hotList } = useQuery({
    queryKey: ["cockpit-hotlist"],
    queryFn: async () => {
      const { data } = await supabase
        .from("deals")
        .select("id, title, lead_score, lead_score_label, debt_amount, debt_country, contacts(full_name)")
        .in("lead_score_label", ["hot", "critical"])
        .eq("status", "open")
        .order("lead_score", { ascending: false })
        .limit(5);
      return data ?? [];
    },
  });

  const { data: nextTasks } = useQuery({
    queryKey: ["cockpit-tasks", user?.id],
    queryFn: async () => {
      const { data } = await supabase
        .from("tasks")
        .select("id, title, due_at, case_id")
        .eq("status", "open")
        .eq("assigned_to", user?.id ?? "")
        .order("due_at", { ascending: true })
        .limit(6);
      return data ?? [];
    },
    enabled: !!user?.id,
  });

  const callsPct = Math.min(100, Math.round(((kpi?.callsToday ?? 0) / DAILY_TARGETS.calls) * 100));
  const convPct = Math.min(100, Math.round(((kpi?.reachedToday ?? 0) / DAILY_TARGETS.conversations) * 100));
  const apptPct = Math.min(100, Math.round(((kpi?.apptsToday ?? 0) / DAILY_TARGETS.appointments) * 100));

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-7xl">
      {/* HERO */}
      <Card className="relative overflow-hidden border-0 bg-gradient-to-br from-[color:var(--kanzlei-navy,oklch(0.25_0.05_250))] via-primary to-primary text-primary-foreground p-6 sm:p-8">
        <div className="absolute -right-16 -top-16 h-64 w-64 rounded-full bg-[color:var(--kanzlei-gold)]/15 blur-3xl" />
        <div className="absolute -left-10 -bottom-20 h-56 w-56 rounded-full bg-[color:var(--kanzlei-red)]/20 blur-3xl" />
        <div className="relative flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-3">
            <p className="text-xs uppercase tracking-[0.25em] text-primary-foreground/70">
              {new Date().toLocaleDateString("de-DE", { weekday: "long", day: "2-digit", month: "long", year: "numeric" })}
            </p>
            <h1 className="font-serif text-3xl sm:text-4xl lg:text-5xl leading-tight">
              {greeting()}, <span className="text-[color:var(--kanzlei-gold)] capitalize">{userName}</span>.
            </h1>
            <p className="text-sm text-primary-foreground/80 max-w-xl">
              {membership?.role_name ? `Rolle: ${membership.role_name}. ` : ""}
              Dein Tagesziel ist klar — jetzt liefern.
            </p>
            <div className="flex items-start gap-3 pt-2 max-w-2xl">
              <Quote className="h-5 w-5 mt-1 text-[color:var(--kanzlei-gold)] shrink-0" />
              <div>
                <p className="font-serif italic text-base sm:text-lg leading-snug">„{quote.text}"</p>
                <p className="text-xs text-primary-foreground/60 mt-1">— {quote.author}</p>
              </div>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button asChild size="lg" className="bg-[color:var(--kanzlei-gold)] text-primary hover:bg-[color:var(--kanzlei-gold)]/90 font-semibold">
              <Link to="/power-dialer"><Zap className="mr-2 h-4 w-4" /> Power Dialer starten</Link>
            </Button>
            <Button asChild size="lg" variant="outline" className="bg-transparent border-primary-foreground/30 text-primary-foreground hover:bg-primary-foreground/10">
              <Link to="/pipeline">Pipeline öffnen <ArrowRight className="ml-2 h-4 w-4" /></Link>
            </Button>
          </div>
        </div>
      </Card>

      {/* QUICK ACTIONS */}
      <DashboardQuickActions />

      {/* TAGES-MISSION */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <DailyGoal label="Anrufe heute" value={kpi?.callsToday ?? 0} target={DAILY_TARGETS.calls} pct={callsPct} icon={Phone} />
        <DailyGoal label="Erreichte Gespräche" value={kpi?.reachedToday ?? 0} target={DAILY_TARGETS.conversations} pct={convPct} icon={Users} />
        <DailyGoal label="Termine heute" value={kpi?.apptsToday ?? 0} target={DAILY_TARGETS.appointments} pct={apptPct} icon={CalendarClock} />
      </div>

      {/* SEKUNDÄR-KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <MiniStat label="Neue Leads" value={kpi?.leadsToday ?? 0} icon={TrendingUp} />
        <MiniStat label="Hot / Critical" value={kpi?.hot ?? 0} icon={Flame} accent="text-[color:var(--kanzlei-red)]" />
        <MiniStat label="Überfällig" value={kpi?.overdue ?? 0} icon={AlertTriangle} accent="text-[color:var(--kanzlei-red)]" />
        <MiniStat label="Meine Tasks" value={kpi?.myTasks ?? 0} icon={CheckSquare} />
        <MiniStat label="Wins / Monat" value={kpi?.wonMonth ?? 0} icon={Trophy} accent="text-[color:var(--kanzlei-gold)]" />
      </div>

      {/* HIT-LIST + TASKS */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card className="lg:col-span-2 p-5">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Flame className="h-5 w-5 text-[color:var(--kanzlei-red)]" />
              <h2 className="font-serif text-lg">Heutige Hit-List</h2>
            </div>
            <Link to="/leads" className="text-xs text-muted-foreground hover:text-foreground">Alle Leads →</Link>
          </div>
          {!hotList?.length ? (
            <p className="text-sm text-muted-foreground py-6 text-center">Keine heißen Leads — Zeit für neue Akquise.</p>
          ) : (
            <ul className="divide-y divide-border">
              {hotList.map((d: any) => (
                <li key={d.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium truncate">{d.contacts?.full_name ?? d.title ?? "Unbenannt"}</p>
                    <p className="text-xs text-muted-foreground truncate">
                      {d.debt_country ?? "—"} · {d.debt_amount ? `${Number(d.debt_amount).toLocaleString("de-DE")} €` : "k.A."}
                    </p>
                  </div>
                  <ScoreBadge value={d.lead_score} />
                  <Button asChild size="sm" variant="ghost">
                    <Link to="/leads/$id" params={{ id: d.id }}>Öffnen</Link>
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Target className="h-5 w-5 text-primary" />
              <h2 className="font-serif text-lg">Heute zu erledigen</h2>
            </div>
            <Link to="/tasks" className="text-xs text-muted-foreground hover:text-foreground">Alle →</Link>
          </div>
          {!nextTasks?.length ? (
            <p className="text-sm text-muted-foreground py-6 text-center">Saubere Liste. Stark.</p>
          ) : (
            <ul className="space-y-3">
              {nextTasks.map((t: any) => {
                const overdue = t.due_at && new Date(t.due_at) < new Date();
                return (
                  <li key={t.id} className="flex items-start gap-2 text-sm">
                    <CheckSquare className={`h-4 w-4 mt-0.5 shrink-0 ${overdue ? "text-[color:var(--kanzlei-red)]" : "text-muted-foreground"}`} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate">{t.title}</p>
                      {t.due_at && (
                        <p className={`text-xs ${overdue ? "text-[color:var(--kanzlei-red)]" : "text-muted-foreground"}`}>
                          {new Date(t.due_at).toLocaleString("de-DE", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}
                          {overdue && " · überfällig"}
                        </p>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>

      <KiHandoverCard />

      <DueOutreachCallsCard />

      {/* PIPELINE-WERT */}
      <Card className="p-6 bg-gradient-to-r from-card to-muted/30">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <p className="text-xs uppercase tracking-wider text-muted-foreground">Aktueller Pipeline-Wert</p>
            <p className="font-serif text-3xl sm:text-4xl mt-1">
              {(kpi?.pipelineValue ?? 0).toLocaleString("de-DE", { style: "currency", currency: "EUR", maximumFractionDigits: 0 })}
            </p>
            <p className="text-xs text-muted-foreground mt-1">Summe aller offenen Schulden in aktiven Leads</p>
          </div>
          <Button asChild variant="outline">
            <Link to="/pipeline">Pipeline analysieren <ArrowRight className="ml-2 h-4 w-4" /></Link>
          </Button>
        </div>
      </Card>
    </div>
  );
}

function DailyGoal({ label, value, target, pct, icon: Icon }: { label: string; value: number; target: number; pct: number; icon: any }) {
  const done = pct >= 100;
  return (
    <Card className="p-5">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <Icon className={`h-4 w-4 ${done ? "text-[color:var(--kanzlei-gold)]" : "text-muted-foreground"}`} />
          <p className="text-xs uppercase tracking-wider text-muted-foreground">{label}</p>
        </div>
        {done && <Trophy className="h-4 w-4 text-[color:var(--kanzlei-gold)]" />}
      </div>
      <div className="flex items-baseline gap-2">
        <span className="font-serif text-3xl">{value}</span>
        <span className="text-sm text-muted-foreground">/ {target}</span>
      </div>
      <Progress value={pct} className="mt-3 h-2" />
      <p className="text-xs text-muted-foreground mt-2">{pct}% des Tagesziels</p>
    </Card>
  );
}

function MiniStat({ label, value, icon: Icon, accent }: { label: string; value: number | string; icon: any; accent?: string }) {
  return (
    <Card className="p-4">
      <div className="flex items-center justify-between">
        <p className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</p>
        <Icon className={`h-4 w-4 ${accent ?? "text-muted-foreground"}`} />
      </div>
      <p className="font-serif text-2xl mt-2">{value}</p>
    </Card>
  );
}
