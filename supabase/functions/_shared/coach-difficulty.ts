// Loads the org-wide live-coach difficulty setting (1–5) and produces a
// short instruction snippet suitable for injection into a system prompt.
// Falls silently back to level 3 ("Standard") on any error — coaching must
// never block on a settings read.

export type CoachDifficultyHint = {
  level: number; // 1..5
  label: string;
  instruction: string;
};

const HINTS: Record<number, { label: string; instruction: string }> = {
  1: {
    label: "Junior",
    instruction:
      "Schwierigkeit 1/5 (Junior): Sei sehr nachsichtig. Lobe früh und konkret. Markiere nur grobe Fehler. Vermeide harten Druck.",
  },
  2: {
    label: "Aufbau",
    instruction:
      "Schwierigkeit 2/5 (Aufbau): Konstruktiver Ton. Fokus auf Grundlagen — Discovery vor Pitch, klarer nächster Schritt. Kleine Stolperer noch nicht voll werten.",
  },
  3: {
    label: "Standard",
    instruction:
      "Schwierigkeit 3/5 (Standard): Ausgewogene Bewertung. Stärken und Lücken klar benennen. Standard-Maßstab für alle Sales-Prinzipien.",
  },
  4: {
    label: "Fortgeschritten",
    instruction:
      "Schwierigkeit 4/5 (Fortgeschritten): Strenger Maßstab. Fordere Wertverankerung vor Preis, 4-Schritt-Einwandbehandlung und harte Abschlusslogik konsequent ein. Unverbindliche Floskeln klar als rote Flagge markieren.",
  },
  5: {
    label: "Senior",
    instruction:
      "Schwierigkeit 5/5 (Senior/Experte): Sehr streng. Kompromisslos bei roten Flaggen (Bitt-Sprache, sofortiger Rabatt, 'ich melde mich', Monolog ohne Frage). Jedes nicht verankerte Preisargument und jeder fehlende verbindliche nächste Schritt zählt.",
  },
};

export async function loadCoachDifficulty(
  adminClient: any,
  organizationId: string,
): Promise<CoachDifficultyHint> {
  let level = 3;
  try {
    const { data } = await adminClient
      .from("settings")
      .select("value")
      .eq("organization_id", organizationId)
      .eq("key", "live_coach_difficulty")
      .maybeSingle();
    const v = (data?.value ?? {}) as { level?: number };
    const raw = Number(v.level);
    if (Number.isFinite(raw)) level = Math.min(5, Math.max(1, Math.round(raw)));
  } catch {
    // ignore — stay at 3
  }
  const h = HINTS[level];
  return { level, label: h.label, instruction: h.instruction };
}
