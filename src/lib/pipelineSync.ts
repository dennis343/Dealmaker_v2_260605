// Materialisiert Wizard-Pipeline-Stages in die operativen Tabellen
// public.pipelines + public.pipeline_stages.
// Verhalten:
//  - Erstellt eine Default-Pipeline („Standard-Pipeline") falls keine existiert.
//  - Synchronisiert die Stages dieser Default-Pipeline so, dass die Reihenfolge
//    und Namen der `pipelineStages` aus der InstanceConfig gespiegelt werden.
//  - Bestehende Stages mit gleichem Namen werden ge-upserted (Position aktualisiert),
//    überzählige werden NUR gelöscht, wenn keine Deals daran hängen.
import { supabase } from "@/integrations/supabase/client";

export interface PipelineSyncResult {
  pipelineId: string;
  inserted: number;
  updated: number;
  kept: number;
  skippedDeletes: number;
}

export async function materializeDefaultPipeline(
  orgId: string,
  stages: string[],
): Promise<PipelineSyncResult> {
  if (!orgId || stages.length === 0) {
    throw new Error("orgId und mindestens 1 Stage erforderlich");
  }

  // 1) Default-Pipeline finden oder anlegen
  const { data: existing, error: pErr } = await supabase
    .from("pipelines")
    .select("id")
    .eq("organization_id", orgId)
    .eq("is_default", true)
    .maybeSingle();
  if (pErr) throw pErr;

  let pipelineId = existing?.id;
  if (!pipelineId) {
    const { data: created, error: cErr } = await supabase
      .from("pipelines")
      .insert({
        organization_id: orgId,
        name: "Standard-Pipeline",
        is_default: true,
      })
      .select("id")
      .single();
    if (cErr) throw cErr;
    pipelineId = created.id;
  }

  // 2) Bestehende Stages laden
  const { data: current, error: sErr } = await supabase
    .from("pipeline_stages")
    .select("id, name, position")
    .eq("pipeline_id", pipelineId);
  if (sErr) throw sErr;

  const byName = new Map((current ?? []).map((s) => [s.name.toLowerCase(), s]));
  const targetNames = new Set(stages.map((n) => n.toLowerCase()));

  let inserted = 0;
  let updated = 0;
  let kept = 0;

  // 3) Upsert in Ziel-Reihenfolge
  for (let i = 0; i < stages.length; i++) {
    const name = stages[i].trim();
    if (!name) continue;
    const lower = name.toLowerCase();
    const isWon = ["gewonnen", "won", "closed won"].includes(lower);
    const isLost = ["verloren", "lost", "closed lost"].includes(lower);
    const existingRow = byName.get(lower);
    if (existingRow) {
      if (existingRow.position !== i) {
        const { error } = await supabase
          .from("pipeline_stages")
          .update({ position: i, is_won_stage: isWon, is_lost_stage: isLost })
          .eq("id", existingRow.id);
        if (error) throw error;
        updated++;
      } else {
        kept++;
      }
    } else {
      const { error } = await supabase.from("pipeline_stages").insert({
        organization_id: orgId,
        pipeline_id: pipelineId,
        name,
        position: i,
        is_won_stage: isWon,
        is_lost_stage: isLost,
      });
      if (error) throw error;
      inserted++;
    }
  }

  // 4) Überzählige Stages — nur löschen wenn keine Deals daran hängen
  let skippedDeletes = 0;
  const toRemove = (current ?? []).filter((s) => !targetNames.has(s.name.toLowerCase()));
  for (const s of toRemove) {
    const { count } = await supabase
      .from("deals")
      .select("id", { count: "exact", head: true })
      .eq("stage_id", s.id);
    if ((count ?? 0) > 0) {
      skippedDeletes++;
      continue;
    }
    const { error } = await supabase.from("pipeline_stages").delete().eq("id", s.id);
    if (error) throw error;
  }

  return { pipelineId, inserted, updated, kept, skippedDeletes };
}
