// Leichtgewichtige Sprachmetriken auf Basis vorhandener Transkripte.
// Wird sowohl in echten Call-Reports als auch (später) im Sparring-Modul verwendet.

const FILLER_WORDS_DE = [
  "ähm", "äh", "öhm", "halt", "irgendwie", "sozusagen", "quasi",
  "im prinzip", "eigentlich", "vielleicht", "ja also", "genau",
];

export type Turn = { speaker: "user" | "ai" | "unknown"; text: string; durationMs?: number };

export type VoiceMetrics = {
  userTurns: number;
  userWords: number;
  userSeconds: number;
  aiSeconds: number;
  avgWpm: number;
  fillerCount: number;
  fillerDensityPerMin: number;
  longestMonologueSeconds: number;
  talkRatio: number; // 0..1 — Anteil User-Sprechzeit
};

export function computeVoiceMetrics(turns: Turn[]): VoiceMetrics {
  let userWords = 0;
  let userSeconds = 0;
  let aiSeconds = 0;
  let userTurns = 0;
  let fillerCount = 0;
  let longestMonologueSeconds = 0;

  for (const t of turns) {
    const sec = (t.durationMs || 0) / 1000;
    if (t.speaker === "ai") {
      aiSeconds += sec;
      continue;
    }
    userTurns++;
    userSeconds += sec;
    const words = t.text.trim().split(/\s+/).filter(Boolean);
    userWords += words.length;
    const lower = t.text.toLowerCase();
    for (const f of FILLER_WORDS_DE) {
      const re = new RegExp(`\\b${f.replace(/ /g, "\\s+")}\\b`, "g");
      const m = lower.match(re);
      if (m) fillerCount += m.length;
    }
    if (sec > longestMonologueSeconds) longestMonologueSeconds = sec;
  }

  const avgWpm = userSeconds > 0 ? Math.round((userWords / userSeconds) * 60) : 0;
  const totalSec = userSeconds + aiSeconds;
  const talkRatio = totalSec > 0 ? userSeconds / totalSec : 0;
  const fillerDensityPerMin = userSeconds > 0 ? Math.round((fillerCount / userSeconds) * 60 * 10) / 10 : 0;

  return {
    userTurns,
    userWords,
    userSeconds: Math.round(userSeconds),
    aiSeconds: Math.round(aiSeconds),
    avgWpm,
    fillerCount,
    fillerDensityPerMin,
    longestMonologueSeconds: Math.round(longestMonologueSeconds),
    talkRatio: Math.round(talkRatio * 100) / 100,
  };
}

// Fallback wenn nur eine Sammlung unmarkierter Transkript-Snippets vorliegt
// (kein Speaker-Tagging, keine Dauern). Aggregiert über die gesamte Sitzungs-Dauer.
export function computeVoiceMetricsFromSnippets(
  snippets: string[],
  totalDurationSec: number,
): VoiceMetrics {
  const combined = snippets.join(" ");
  const words = combined.trim().split(/\s+/).filter(Boolean);
  const lower = combined.toLowerCase();
  let fillerCount = 0;
  for (const f of FILLER_WORDS_DE) {
    const re = new RegExp(`\\b${f.replace(/ /g, "\\s+")}\\b`, "g");
    const m = lower.match(re);
    if (m) fillerCount += m.length;
  }
  let longestSegmentWords = 0;
  for (const s of snippets) {
    const w = s.trim().split(/\s+/).filter(Boolean).length;
    if (w > longestSegmentWords) longestSegmentWords = w;
  }
  const safeDur = Math.max(1, totalDurationSec);
  const avgWpm = Math.round((words.length / safeDur) * 60);
  const fillerDensityPerMin = Math.round((fillerCount / safeDur) * 60 * 10) / 10;
  // Heuristik: längstes Monolog-Segment ≈ Wörter / avgWpm * 60 Sek.
  const longestMonologueSeconds = avgWpm > 0
    ? Math.round((longestSegmentWords / avgWpm) * 60)
    : 0;

  return {
    userTurns: snippets.length,
    userWords: words.length,
    userSeconds: safeDur,
    aiSeconds: 0,
    avgWpm,
    fillerCount,
    fillerDensityPerMin,
    longestMonologueSeconds,
    talkRatio: 1,
  };
}
