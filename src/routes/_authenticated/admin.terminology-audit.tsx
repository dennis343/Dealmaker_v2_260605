// audit-ignore-file – Reportseite zeigt die verbotenen Begriffe an und darf sie deshalb enthalten.
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AlertTriangle, CheckCircle2, FileWarning, RefreshCw, Filter } from "lucide-react";
import { useAuth } from "@/lib/auth";
import report from "@/data/terminology-audit.json";

type Finding = {
  file: string;
  line: number;
  column: number;
  rule: string;
  term: string;
  replacement: string;
  reason: string;
  severity: "error" | "warning";
  context: string;
};

type Report = {
  generatedAt: string;
  filesScanned: number;
  rules: { id: string; term: string; replacement: string; reason: string }[];
  counts: {
    total: number;
    errors: number;
    warnings: number;
    byRule: Record<string, number>;
    byFile: Record<string, number>;
  };
  findings: Finding[];
};

export const Route = createFileRoute("/_authenticated/admin/terminology-audit")({
  component: TerminologyAuditPage,
});

function TerminologyAuditPage() {
  const { hasPermission, membership } = useAuth();
  const isSuperAdmin = membership?.role_name === "Super Admin";
  const canView = isSuperAdmin || hasPermission("manage_system_settings");

  const data = report as Report;
  const [query, setQuery] = useState("");
  const [activeRule, setActiveRule] = useState<string | "all">("all");
  const [severity, setSeverity] = useState<"all" | "error" | "warning">("all");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return data.findings.filter((f) => {
      if (activeRule !== "all" && f.rule !== activeRule) return false;
      if (severity !== "all" && f.severity !== severity) return false;
      if (!q) return true;
      return (
        f.file.toLowerCase().includes(q) ||
        f.context.toLowerCase().includes(q) ||
        f.term.toLowerCase().includes(q)
      );
    });
  }, [data.findings, query, activeRule, severity]);

  const grouped = useMemo(() => {
    const map = new Map<string, Finding[]>();
    for (const f of filtered) {
      const arr = map.get(f.file) ?? [];
      arr.push(f);
      map.set(f.file, arr);
    }
    return [...map.entries()].sort((a, b) => b[1].length - a[1].length);
  }, [filtered]);

  if (!canView) {
    return (
      <Card className="p-6">
        <p className="text-sm">Für den Terminologie-Audit ist eine System-Admin-Berechtigung erforderlich.</p>
      </Card>
    );
  }

  const noErrors = data.counts.errors === 0;

  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-serif text-2xl">Terminologie-Audit</h2>
        <p className="text-sm text-muted-foreground mt-1 max-w-3xl">
          Automatische Prüfung der gesamten Oberfläche auf veraltete Bezeichnungen
          (z. B. alte Modul- oder Bereichs-Namen). Der Bericht wird beim Build
          erzeugt und kann CI fehlschlagen lassen. Letzte Erzeugung:{" "}
          <span className="font-medium text-foreground">
            {new Date(data.generatedAt).toLocaleString("de-DE")}
          </span>{" "}
          · {data.filesScanned} Dateien gescannt.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Card className={`p-4 ${noErrors ? "" : "border-destructive/40"}`}>
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            {noErrors ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            ) : (
              <AlertTriangle className="h-4 w-4 text-destructive" />
            )}
            Fehler (CI-relevant)
          </div>
          <div className="mt-1 text-2xl font-semibold">{data.counts.errors}</div>
          <div className="text-xs text-muted-foreground">
            Verbotene Begriffe in user-sichtbaren Texten.
          </div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <FileWarning className="h-4 w-4 text-amber-600" />
            Warnungen
          </div>
          <div className="mt-1 text-2xl font-semibold">{data.counts.warnings}</div>
          <div className="text-xs text-muted-foreground">
            Treffer in Kommentaren – CI bleibt grün, sollten aber aufgeräumt werden.
          </div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Filter className="h-4 w-4" />
            Betroffene Dateien
          </div>
          <div className="mt-1 text-2xl font-semibold">{Object.keys(data.counts.byFile).length}</div>
          <div className="text-xs text-muted-foreground">
            Eindeutige Dateien mit mindestens einem Treffer.
          </div>
        </Card>
      </div>

      <Card className="p-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground mr-1">
            Regeln
          </span>
          <Button
            size="sm"
            variant={activeRule === "all" ? "default" : "outline"}
            onClick={() => setActiveRule("all")}
          >
            Alle ({data.counts.total})
          </Button>
          {data.rules.map((r) => (
            <Button
              key={r.id}
              size="sm"
              variant={activeRule === r.id ? "default" : "outline"}
              onClick={() => setActiveRule(r.id)}
              title={`${r.reason} Empfehlung: ${r.replacement}`}
            >
              {r.term} ({data.counts.byRule[r.id] ?? 0})
            </Button>
          ))}
          <div className="mx-2 h-5 w-px bg-border" />
          <Button
            size="sm"
            variant={severity === "all" ? "default" : "outline"}
            onClick={() => setSeverity("all")}
          >
            Alle Schweregrade
          </Button>
          <Button
            size="sm"
            variant={severity === "error" ? "default" : "outline"}
            onClick={() => setSeverity("error")}
          >
            Nur Fehler
          </Button>
          <Button
            size="sm"
            variant={severity === "warning" ? "default" : "outline"}
            onClick={() => setSeverity("warning")}
          >
            Nur Warnungen
          </Button>
          <Input
            placeholder="Datei oder Text suchen..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="ml-auto w-full sm:w-64"
          />
        </div>
      </Card>

      {grouped.length === 0 ? (
        <Card className="p-6 text-sm text-muted-foreground flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 text-emerald-600" /> Keine Treffer für die aktuelle Auswahl.
        </Card>
      ) : (
        <div className="space-y-3">
          {grouped.map(([file, items]) => (
            <Card key={file} className="overflow-hidden">
              <div className="flex items-center justify-between px-4 py-2 border-b bg-muted/40">
                <div className="font-mono text-xs truncate" title={file}>{file}</div>
                <Badge variant="secondary" className="text-[10px]">
                  {items.length} {items.length === 1 ? "Treffer" : "Treffer"}
                </Badge>
              </div>
              <ul className="divide-y">
                {items.map((f, i) => (
                  <li key={i} className="px-4 py-2 text-sm flex flex-col gap-1">
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      <span className="font-mono">L{f.line}:{f.column}</span>
                      <Badge
                        variant={f.severity === "error" ? "destructive" : "secondary"}
                        className="h-4 px-1.5 text-[10px]"
                      >
                        {f.severity === "error" ? "Fehler" : "Warnung"}
                      </Badge>
                      <span>
                        „{f.term}" → empfohlen: <span className="font-medium text-foreground">{f.replacement}</span>
                      </span>
                    </div>
                    <code className="block text-xs bg-muted/40 rounded px-2 py-1 font-mono overflow-x-auto">
                      {f.context}
                    </code>
                  </li>
                ))}
              </ul>
            </Card>
          ))}
        </div>
      )}

      <Card className="p-4 text-xs text-muted-foreground space-y-2">
        <div className="flex items-center gap-2 text-foreground font-medium">
          <RefreshCw className="h-3.5 w-3.5" /> Bericht aktualisieren
        </div>
        <p>
          Der Bericht wird lokal mit{" "}
          <code className="font-mono bg-muted/60 px-1 rounded">node scripts/terminology-audit.mjs</code>{" "}
          erzeugt und nach <code className="font-mono">src/data/terminology-audit.json</code> geschrieben.
          Für CI: <code className="font-mono bg-muted/60 px-1 rounded">node scripts/terminology-audit.mjs --ci</code>{" "}
          – Exit-Code 1, sobald mindestens ein Fehler vorliegt.
        </p>
        <p>
          Dateien können per Marker-Kommentar <code className="font-mono">audit-ignore-file</code>{" "}
          komplett vom Scan ausgenommen werden (z. B. diese Reportseite selbst).
        </p>
        <Link to="/admin" className="inline-block underline text-foreground">Zurück zur Admin-Übersicht</Link>
      </Card>
    </div>
  );
}
