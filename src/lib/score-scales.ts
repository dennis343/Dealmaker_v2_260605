// Organisationsweit konfigurierbare Skalen / Bewertungs-Bänder.
// Jede Skala besitzt mehrere Bänder mit Tonalität (poor/neutral/good/excellent),
// damit jede Zahl im UI mit Bezugsrahmen ("schlecht/neutral/positiv/sehr gut") angezeigt wird.

import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";

export type ScoreTone = "poor" | "neutral" | "good" | "excellent";

export type ScoreBand = {
  key: string;
  label: string;
  min: number;
  max: number;
  tone: ScoreTone;
};

export type ScoreScale = {
  id: string;
  organization_id: string;
  scale_key: string;
  label: string;
  description: string | null;
  unit: string;
  min_value: number;
  max_value: number;
  direction: "higher_is_better" | "lower_is_better";
  bands: ScoreBand[];
  is_system: boolean;
};

// Tailwind-Klassen pro Tonalität — semantische Farbcodierung systemweit einheitlich.
export const TONE_STYLES: Record<ScoreTone, { badge: string; bar: string; dot: string; text: string }> = {
  poor:      { badge: "bg-red-100 text-red-800 border-red-200",       bar: "bg-red-500",   dot: "bg-red-500",   text: "text-red-700" },
  neutral:   { badge: "bg-slate-100 text-slate-700 border-slate-200", bar: "bg-slate-400", dot: "bg-slate-400", text: "text-slate-700" },
  good:      { badge: "bg-sky-100 text-sky-800 border-sky-200",       bar: "bg-sky-500",   dot: "bg-sky-500",   text: "text-sky-700" },
  excellent: { badge: "bg-emerald-100 text-emerald-800 border-emerald-200", bar: "bg-emerald-500", dot: "bg-emerald-500", text: "text-emerald-700" },
};

export const TONE_LABEL: Record<ScoreTone, string> = {
  poor: "Kritisch",
  neutral: "Neutral",
  good: "Positiv",
  excellent: "Sehr gut",
};

export function findBand(scale: ScoreScale | undefined | null, value: number | null | undefined): ScoreBand | null {
  if (!scale || value == null || isNaN(value as number)) return null;
  const v = Number(value);
  // Suche das passende Band, in dem v ∈ [min,max] liegt
  for (const b of scale.bands) {
    if (v >= b.min && v <= b.max) return b;
  }
  // Fallback: Rand-Bänder
  const sorted = [...scale.bands].sort((a, b) => a.min - b.min);
  if (sorted.length === 0) return null;
  if (v < sorted[0].min) return sorted[0];
  return sorted[sorted.length - 1];
}

export function useScoreScale(scaleKey: string) {
  const { membership } = useAuth();
  const orgId = membership?.organization_id ?? null;
  return useQuery({
    queryKey: ["score_scale", orgId, scaleKey],
    enabled: !!orgId,
    staleTime: 5 * 60 * 1000,
    queryFn: async (): Promise<ScoreScale | null> => {
      const { data, error } = await supabase
        .from("score_scales" as any)
        .select("*")
        .eq("organization_id", orgId!)
        .eq("scale_key", scaleKey)
        .maybeSingle();
      if (error) throw error;
      return (data as any) ?? null;
    },
  });
}

export function useScoreScales() {
  const { membership } = useAuth();
  const orgId = membership?.organization_id ?? null;
  return useQuery({
    queryKey: ["score_scales", orgId],
    enabled: !!orgId,
    staleTime: 60 * 1000,
    queryFn: async (): Promise<ScoreScale[]> => {
      const { data, error } = await supabase
        .from("score_scales" as any)
        .select("*")
        .eq("organization_id", orgId!)
        .order("label");
      if (error) throw error;
      return (data as any[]) ?? [];
    },
  });
}
