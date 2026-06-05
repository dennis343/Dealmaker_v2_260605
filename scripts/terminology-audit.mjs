#!/usr/bin/env node
// Terminologie-Audit für Dealmaker CRM
// Scannt user-sichtbare Texte (String-Literale, JSX-Text) unter src/ nach
// veralteten Bezeichnungen. Schreibt Bericht nach src/data/terminology-audit.json
// und beendet sich mit Exit-Code 1, falls Funde existieren (für CI).
//
// Verbotene Begriffe stammen aus mem://coding-rules.md (Sidebar-Navigation v0.681)
// und dem Master-Korrektur-Prompt.

import { readFileSync, writeFileSync, mkdirSync, readdirSync, statSync } from "node:fs";
import { join, relative, extname } from "node:path";

const ROOT = process.cwd();
const SRC = join(ROOT, "src");
const OUT_DIR = join(SRC, "data");
const OUT_FILE = join(OUT_DIR, "terminology-audit.json");

// Begriffe, die in user-sichtbaren Texten NICHT vorkommen dürfen.
// "replacement" ist nur eine Empfehlung, kein automatisches Ersetzen.
const RULES = [
  {
    id: "outreach",
    pattern: /(?<![A-Za-z0-9_\-\/])Outreach(?![A-Za-z0-9_\-\/])/g,
    label: "Outreach",
    replacement: "Automationen",
    reason: "Verbotene Bezeichnung. Sidebar-Modul heisst seit v0.681 Automationen.",
  },
  {
    id: "call-intelligence",
    pattern: /(?<![A-Za-z0-9_\-\/])Call[\s\u00A0]Intelligence(?![A-Za-z0-9_\-\/])/g,
    label: "Call Intelligence",
    replacement: "Call-Coach",
    reason: "Verbotene Bezeichnung. Modul heisst seit v0.681 Call-Coach.",
  },
];

// Dateien/Pfade, die komplett vom Scan ausgenommen werden.
const SKIP_DIRS = new Set(["node_modules", "dist", ".output", ".tanstack", "data"]);
const SKIP_FILE_SUBSTR = [
  "src/integrations/",            // auto-generiert / OAuth-Broker
  "src/routeTree.gen.ts",
  "src/data/terminology-audit",
];
// Dateien, die per Konvention ausgenommen werden (Audit-Tool selbst).
const IGNORE_MARKER = "audit-ignore-file";

const EXT = new Set([".ts", ".tsx"]);

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const full = join(dir, name);
    const s = statSync(full);
    if (s.isDirectory()) walk(full, out);
    else if (EXT.has(extname(name))) out.push(full);
  }
  return out;
}

function isSkipped(relPath) {
  return SKIP_FILE_SUBSTR.some((s) => relPath.includes(s));
}

// Sehr einfache Heuristik: Wir scannen Zeile für Zeile. Pro Match wird der
// umgebende Kontext gespeichert. Kommentare (//, /* … */, JSDoc) werden
// erkannt und als "comment" markiert — sie sind nicht user-sichtbar und
// werden in der Bewertung als Warning statt Error behandelt.
function classifyLine(line) {
  const trimmed = line.trim();
  if (trimmed.startsWith("//") || trimmed.startsWith("*") || trimmed.startsWith("/*")) {
    return "comment";
  }
  return "code";
}

function scanFile(absPath) {
  const rel = relative(ROOT, absPath).replace(/\\/g, "/");
  if (isSkipped(rel)) return [];
  const src = readFileSync(absPath, "utf8");
  if (src.includes(IGNORE_MARKER)) return [];
  const lines = src.split(/\r?\n/);
  const findings = [];
  for (const rule of RULES) {
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      rule.pattern.lastIndex = 0;
      let m;
      while ((m = rule.pattern.exec(line)) !== null) {
        const kind = classifyLine(line);
        findings.push({
          file: rel,
          line: i + 1,
          column: m.index + 1,
          rule: rule.id,
          term: rule.label,
          replacement: rule.replacement,
          reason: rule.reason,
          severity: kind === "comment" ? "warning" : "error",
          context: line.trim().slice(0, 200),
        });
      }
    }
  }
  return findings;
}

function main() {
  const start = Date.now();
  const files = walk(SRC);
  const all = [];
  for (const f of files) all.push(...scanFile(f));

  const summary = {
    generatedAt: new Date().toISOString(),
    durationMs: Date.now() - start,
    filesScanned: files.length,
    rules: RULES.map((r) => ({ id: r.id, term: r.label, replacement: r.replacement, reason: r.reason })),
    counts: {
      total: all.length,
      errors: all.filter((f) => f.severity === "error").length,
      warnings: all.filter((f) => f.severity === "warning").length,
      byRule: Object.fromEntries(RULES.map((r) => [r.id, all.filter((f) => f.rule === r.id).length])),
      byFile: all.reduce((acc, f) => {
        acc[f.file] = (acc[f.file] || 0) + 1;
        return acc;
      }, {}),
    },
    findings: all,
  };

  mkdirSync(OUT_DIR, { recursive: true });
  writeFileSync(OUT_FILE, JSON.stringify(summary, null, 2) + "\n", "utf8");

  const mode = process.argv.includes("--ci") ? "ci" : "report";
  // eslint-disable-next-line no-console
  console.log(
    `[terminology-audit] ${files.length} Dateien gescannt · ${summary.counts.errors} Fehler · ${summary.counts.warnings} Warnungen · Bericht: ${relative(ROOT, OUT_FILE)}`,
  );
  if (mode === "ci" && summary.counts.errors > 0) {
    // eslint-disable-next-line no-console
    console.error(`[terminology-audit] CI-Fail: ${summary.counts.errors} verbotene Bezeichnung(en) in user-sichtbarem Text gefunden.`);
    for (const f of all.filter((x) => x.severity === "error").slice(0, 50)) {
      // eslint-disable-next-line no-console
      console.error(`  · ${f.file}:${f.line}  „${f.term}" → ${f.replacement}`);
    }
    process.exit(1);
  }
}

main();
