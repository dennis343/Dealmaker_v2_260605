// Synchronisiert die in module.config.ts deklarierten Versionen mit der DB.
// - Läuft beim App-Start (siehe RootComponent → useEffect)
// - Schreibt eine Historien-Zeile bei jedem Upgrade/Downgrade
// - Respektiert "locked": gesperrte Module werden nicht geändert
// - Org-scoped: nur die aktuelle Organisation wird angefasst (RLS macht den Rest)
import { MODULE_VERSIONS, MODULE_META } from "@/module.config";
import { supabase } from "@/integrations/supabase/client";

function compareSemver(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
}

export async function syncModuleVersions(orgId: string): Promise<void> {
  if (!orgId) return;

  for (const [moduleKey, version] of Object.entries(MODULE_VERSIONS)) {
    const { data: cur, error } = await supabase
      .from("module_status")
      .select("version, locked")
      .eq("organization_id", orgId)
      .eq("module_key", moduleKey)
      .maybeSingle();

    if (error) {
      console.warn(`[moduleSync] read ${moduleKey} failed`, error.message);
      continue;
    }

    // Neuer Eintrag → einfügen + initial in History
    if (!cur) {
      const meta = MODULE_META[moduleKey];
      const insRes = await supabase.from("module_status").insert({
        organization_id: orgId,
        module_key: moduleKey,
        module_name: meta?.label ?? moduleKey,
        version,
        installed_by: "auto",
        installed_at: new Date().toISOString(),
        enabled: true,
        status: "unknown",
      });
      if (insRes.error) {
        console.warn(`[moduleSync] insert ${moduleKey} failed`, insRes.error.message);
        continue;
      }
      await supabase.from("module_version_history").insert({
        organization_id: orgId,
        module_key: moduleKey,
        to_version: version,
        direction: "initial",
        notes: "auto-detected on first run",
      });
      continue;
    }

    if (cur.locked && cur.version !== version) {
      console.warn(`[moduleSync] "${moduleKey}" gesperrt auf ${cur.version} – Sync übersprungen`);
      continue;
    }
    if (cur.version === version) continue;

    const direction = compareSemver(version, cur.version ?? "0.0.0") > 0 ? "upgrade" : "downgrade";
    await supabase
      .from("module_status")
      .update({ version, installed_at: new Date().toISOString(), installed_by: "auto" })
      .eq("organization_id", orgId)
      .eq("module_key", moduleKey);
    await supabase.from("module_version_history").insert({
      organization_id: orgId,
      module_key: moduleKey,
      from_version: cur.version,
      to_version: version,
      direction,
    });
  }
}
