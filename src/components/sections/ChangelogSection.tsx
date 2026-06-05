import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Shield, Sparkles, Wrench, Bug, ArrowRight, PartyPopper } from "lucide-react";
import { APP_VERSION } from "@/lib/version";

type Entry = {
  id: string; category: "security" | "feature" | "improvement" | "fix";
  title: string; description: string | null; benefit: string | null;
  link: string | null; cta_label: string | null; position: number;
};
type Version = {
  id: string; version: string; released_at: string;
  summary: string; headline: string | null; intro: string | null;
  entries: Entry[];
};

const CAT = {
  security:    { label: "Sicherer geworden", icon: Shield,   className: "bg-red-100 text-red-800 hover:bg-red-100" },
  feature:     { label: "Neu für Dich",      icon: Sparkles, className: "bg-emerald-100 text-emerald-800 hover:bg-emerald-100" },
  improvement: { label: "Jetzt einfacher",   icon: Wrench,   className: "bg-blue-100 text-blue-800 hover:bg-blue-100" },
  fix:         { label: "Behoben",           icon: Bug,      className: "bg-amber-100 text-amber-900 hover:bg-amber-100" },
} as const;

function formatDateTime(iso: string) {
  const d = new Date(iso);
  const date = d.toLocaleDateString("de-DE", {
    day: "2-digit", month: "long", year: "numeric", timeZone: "Europe/Berlin",
  });
  const time = d.toLocaleTimeString("de-DE", {
    hour: "2-digit", minute: "2-digit", timeZone: "Europe/Berlin",
  });
  return `${date}, ${time} Uhr MESZ`;
}

export function ChangelogSection({ withHeader = true }: { withHeader?: boolean }) {
  const { data, isLoading } = useQuery({
    queryKey: ["changelog", "v2"],
    queryFn: async (): Promise<Version[]> => {
      const { data: versions, error } = await supabase
        .from("app_versions")
        .select("id, version, released_at, summary, headline, intro")
        .order("released_at", { ascending: false })
        .limit(15);
      if (error) throw error;
      const ids = (versions ?? []).map((v: any) => v.id);
      if (!ids.length) return [];
      const { data: entries } = await supabase
        .from("changelog_entries")
        .select("id, version_id, category, title, description, benefit, link, cta_label, position")
        .in("version_id", ids)
        .order("position", { ascending: true });
      return (versions ?? []).map((v: any) => ({
        ...v,
        entries: (entries ?? []).filter((e: any) => e.version_id === v.id),
      }));
    },
  });

  const list = data ?? [];
  const latest = list[0];
  const older = list.slice(1);

  return (
    <div className="space-y-8">
      {withHeader && (
        <div className="flex items-end justify-between flex-wrap gap-3">
          <div className="space-y-1">
            <h2 className="font-serif text-2xl">Was ist neu?</h2>
            <p className="text-sm text-muted-foreground max-w-xl">
              Hier siehst Du, was sich in der App geändert hat – jeweils mit kurzem Nutzen und
              einem Direkt-Link, wo Du es ausprobieren kannst.
            </p>
          </div>
          <Badge variant="outline" className="text-sm">Aktuell: v{APP_VERSION}</Badge>
        </div>
      )}

      {isLoading && (
        <Card className="p-6 text-sm text-muted-foreground">Wird geladen …</Card>
      )}

      {!isLoading && !list.length && (
        <Card className="p-6 text-sm text-muted-foreground">Noch keine Versionen erfasst.</Card>
      )}

      {/* Aktuellste Version – Willkommens-Karte */}
      {latest && (
        <Card className="p-6 border-primary/30 bg-primary/5">
          <div className="flex items-start gap-3 mb-4">
            <div className="rounded-full bg-primary/15 p-2 shrink-0">
              <PartyPopper className="h-5 w-5 text-primary" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <span className="text-xs uppercase tracking-wide text-primary font-semibold">
                  Neu in Version {latest.version}
                </span>
                <span className="text-xs text-muted-foreground">{formatDateTime(latest.released_at)}</span>
              </div>
              <h3 className="font-serif text-xl mt-1">
                {latest.headline || latest.summary}
              </h3>
              {latest.intro && (
                <p className="text-sm text-muted-foreground mt-2 leading-relaxed">{latest.intro}</p>
              )}
            </div>
          </div>

          <ul className="space-y-4">
            {latest.entries.map((e) => (
              <EntryRow key={e.id} entry={e} highlight />
            ))}
          </ul>
        </Card>
      )}

      {/* Ältere Versionen */}
      {older.length > 0 && (
        <div className="space-y-1">
          <h3 className="font-serif text-lg">Frühere Versionen</h3>
          <p className="text-sm text-muted-foreground">Alles, was wir vorher verbessert haben.</p>
        </div>
      )}

      <div className="space-y-4">
        {older.map((v) => (
          <Card key={v.id} className="p-5">
            <div className="flex items-baseline justify-between flex-wrap gap-2 mb-3">
              <div className="flex items-baseline gap-3 flex-wrap">
                <span className="font-serif text-xl">v{v.version}</span>
                <span className="text-sm font-medium">
                  {v.headline || v.summary}
                </span>
              </div>
              <span className="text-xs text-muted-foreground">{formatDateTime(v.released_at)}</span>
            </div>
            {v.intro && (
              <p className="text-sm text-muted-foreground mb-3">{v.intro}</p>
            )}
            <ul className="space-y-3">
              {v.entries.map((e) => (
                <EntryRow key={e.id} entry={e} />
              ))}
            </ul>
          </Card>
        ))}
      </div>
    </div>
  );
}

function EntryRow({ entry, highlight = false }: { entry: Entry; highlight?: boolean }) {
  const meta = CAT[entry.category] ?? CAT.improvement;
  const Icon = meta.icon;
  return (
    <li className="flex flex-col sm:flex-row gap-3 sm:items-start">
      <Badge className={`${meta.className} shrink-0 self-start inline-flex items-center gap-1`}>
        <Icon className="h-3 w-3" /> {meta.label}
      </Badge>
      <div className="flex-1 min-w-0 space-y-1.5">
        <div className={highlight ? "font-medium" : "text-sm font-medium"}>{entry.title}</div>
        {entry.benefit && (
          <p className="text-sm">
            <span className="text-muted-foreground">Was bringt mir das? </span>
            <span>{entry.benefit}</span>
          </p>
        )}
        {entry.description && (
          <p className="text-sm text-muted-foreground">{entry.description}</p>
        )}
        {entry.link && (
          <div className="pt-1">
            <Button asChild size="sm" variant={highlight ? "default" : "outline"}>
              <Link to={entry.link as any}>
                {entry.cta_label || "Ansehen"}
                <ArrowRight className="h-3.5 w-3.5 ml-1" />
              </Link>
            </Button>
          </div>
        )}
      </div>
    </li>
  );
}
