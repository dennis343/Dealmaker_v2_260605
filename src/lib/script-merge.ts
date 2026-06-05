// Merge-Tags und Sektions-Matching für Live-Skripte (Teleprompter)
//
// Tag-Syntax: {{field_key}} — wird gegen contact + deal + custom_field_values aufgelöst.
// Unbekannte oder leere Felder werden als hervorgehobene Lücke (▢) gerendert,
// damit der Vertriebler erkennt, dass hier noch etwas fehlt.

export type ScriptSection = {
  id: string;
  title: string;
  body: string;
  trigger_keywords?: string[]; // optional: Wörter im Kunden-Sprech, die diese Sektion auslösen
  goal?: string;               // optional: was erreicht werden soll
};

export type CallScript = {
  id: string;
  organization_id: string;
  user_id: string | null;
  name: string;
  script_type: "setting" | "closing" | "discovery" | "custom";
  description: string | null;
  sections: ScriptSection[];
  is_active: boolean;
  is_default: boolean;
};

export type MergeContext = Record<string, string | number | null | undefined>;

/** Ersetzt {{key}} im Text gegen Werte aus dem Kontext. Liefert Segmente
 *  zurück, damit Lücken visuell hervorgehoben werden können. */
export function renderMergedSegments(
  body: string,
  ctx: MergeContext,
): { text: string; missing: boolean; key?: string }[] {
  const out: { text: string; missing: boolean; key?: string }[] = [];
  const re = /\{\{\s*([a-zA-Z0-9_.]+)\s*\}\}/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(body))) {
    if (m.index > last) out.push({ text: body.slice(last, m.index), missing: false });
    const key = m[1];
    const v = ctx[key];
    if (v === undefined || v === null || v === "") {
      out.push({ text: `▢ ${key}`, missing: true, key });
    } else {
      out.push({ text: String(v), missing: false, key });
    }
    last = m.index + m[0].length;
  }
  if (last < body.length) out.push({ text: body.slice(last), missing: false });
  return out;
}

/** Schlanke Plain-Text-Variante (für Suche, Logs, Fallback). */
export function renderMergedText(body: string, ctx: MergeContext): string {
  return renderMergedSegments(body, ctx).map((s) => s.text).join("");
}

/** Liefert die im Body verwendeten Merge-Keys (für Editor-Validierung). */
export function extractMergeKeys(body: string): string[] {
  const out = new Set<string>();
  const re = /\{\{\s*([a-zA-Z0-9_.]+)\s*\}\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(body))) out.add(m[1]);
  return [...out];
}

/** Ermittelt die wahrscheinlichste Sektion anhand des letzten Kunden-Sprechs.
 *  Nutzt Trigger-Keywords aus den Sektionen — längster Treffer gewinnt.
 *  (Schmale Variante, wird intern von matchSectionWithConfidence verwendet.) */
export function matchSectionByTranscript(
  sections: ScriptSection[],
  customerWindow: string,
): ScriptSection | null {
  return matchSectionWithConfidence(sections, customerWindow).section;
}

export type SectionMatch = {
  section: ScriptSection | null;
  confidence: number;          // 0 … 1
  margin: number;              // Abstand zum zweitbesten Treffer (0 … 1)
  reasons: string[];           // welche Keywords haben getroffen
  runnerUp?: ScriptSection | null;
};

/** Konfidenz-basierter Sektions-Matcher.
 *  - Mehrere Trigger zählen mehr als einer (sub-linear)
 *  - Längere/seltenere Wörter bekommen mehr Gewicht
 *  - Recency: jüngere Sätze im Fenster zählen mehr
 *  - Liefert zusätzlich zum besten Treffer den Abstand zum zweitbesten,
 *    damit der Caller einen Hysterese-Schwellwert anwenden kann. */
export function matchSectionWithConfidence(
  sections: ScriptSection[],
  customerWindow: string,
): SectionMatch {
  const text = (customerWindow || "").toLowerCase();
  if (!text.trim() || sections.length === 0) {
    return { section: null, confidence: 0, margin: 0, reasons: [] };
  }
  // Recency-Gewichtung: letzte Sätze stärker
  const sentences = text.split(/[.!?\n]+/).map((s) => s.trim()).filter(Boolean);
  const recencyWeight = (idx: number) =>
    sentences.length <= 1 ? 1 : 0.4 + 0.6 * (idx / (sentences.length - 1));

  type Score = { section: ScriptSection; score: number; reasons: string[] };
  const scored: Score[] = [];
  for (const s of sections) {
    const triggers = (s.trigger_keywords ?? [])
      .map((t) => t.toLowerCase().trim())
      .filter(Boolean);
    if (!triggers.length) {
      scored.push({ section: s, score: 0, reasons: [] });
      continue;
    }
    let score = 0;
    const reasons: string[] = [];
    for (const t of triggers) {
      // Längere Trigger wiegen mehr (cap bei 12 Zeichen)
      const lenWeight = Math.min(12, t.length) / 12;
      let hit = 0;
      sentences.forEach((sent, i) => {
        if (sent.includes(t)) {
          hit += recencyWeight(i);
        }
      });
      if (hit > 0) {
        score += hit * (0.6 + 0.4 * lenWeight);
        reasons.push(t);
      }
    }
    // sub-linear: zwei Treffer ≠ doppelt so sicher
    score = score > 0 ? Math.sqrt(score) : 0;
    scored.push({ section: s, score, reasons });
  }
  scored.sort((a, b) => b.score - a.score);
  const top = scored[0];
  const second = scored[1];
  const max = top?.score ?? 0;
  // Normalisierung: 1.5 entspricht ~"sicher"
  const confidence = Math.max(0, Math.min(1, max / 1.5));
  const margin = max > 0 ? Math.max(0, (max - (second?.score ?? 0)) / max) : 0;
  return {
    section: max > 0 ? top.section : null,
    confidence,
    margin,
    reasons: top?.reasons ?? [],
    runnerUp: second?.section ?? null,
  };
}

/** Editor-Validierung: prüft Body auf Syntax-/Feld-Probleme. */
export type MergeFieldIssue = {
  key: string;
  kind: "unknown" | "invalid_syntax" | "empty";
  message: string;
};
export function validateScriptBody(
  body: string,
  knownKeys: Set<string>,
): MergeFieldIssue[] {
  const issues: MergeFieldIssue[] = [];
  // Defekte Klammern: {{ ohne }} oder {{ }} leer
  const openOnly = (body.match(/\{\{(?![^{}]*\}\})/g) ?? []).length;
  if (openOnly > 0) {
    issues.push({
      key: "",
      kind: "invalid_syntax",
      message: `${openOnly}× nicht geschlossener Platzhalter ({{ … ohne }}).`,
    });
  }
  const reAll = /\{\{\s*([^}]*?)\s*\}\}/g;
  let m: RegExpExecArray | null;
  while ((m = reAll.exec(body))) {
    const raw = m[1];
    if (!raw.trim()) {
      issues.push({ key: "", kind: "empty", message: "Leerer Platzhalter {{ }}." });
      continue;
    }
    if (!/^[a-zA-Z0-9_.]+$/.test(raw)) {
      issues.push({
        key: raw,
        kind: "invalid_syntax",
        message: `„${raw}" enthält ungültige Zeichen — erlaubt: Buchstaben, Zahlen, _, .`,
      });
      continue;
    }
    if (!knownKeys.has(raw)) {
      issues.push({
        key: raw,
        kind: "unknown",
        message: `„${raw}" ist nicht im Lead/Deal/Custom-Feld vorhanden — wird im Call als Lücke (▢) angezeigt.`,
      });
    }
  }
  return issues;
}

/** Standard-Felder, die jeder Lead anbietet (immer im Picker verfügbar). */
export const BUILTIN_MERGE_FIELDS: { key: string; label: string; example: string }[] = [
  { key: "first_name",      label: "Vorname",         example: "Maria" },
  { key: "last_name",       label: "Nachname",        example: "Müller" },
  { key: "full_name",       label: "Voller Name",     example: "Maria Müller" },
  { key: "email",           label: "E-Mail",          example: "maria@example.de" },
  { key: "phone",           label: "Telefon",         example: "+49 …" },
  { key: "city",            label: "Stadt",           example: "Berlin" },
  { key: "country",         label: "Land",            example: "DE" },
  { key: "deal_title",      label: "Deal-Titel",      example: "Restschuldbefreiung" },
  { key: "occasion",        label: "Anlass",          example: "schnelle Restschuldbefreiung" },
  { key: "debt_amount",     label: "Schuldenhöhe",    example: "12.500" },
  { key: "lead_score",      label: "Lead-Score",      example: "63" },
  { key: "deal_temperature",label: "Temperatur",      example: "warm" },
];
