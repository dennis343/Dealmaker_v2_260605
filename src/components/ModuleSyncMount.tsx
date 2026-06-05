// Phase 1.6 — Modul-Versions-Sync.
// Läuft 1× pro Session sobald eine aktive Org-Membership vorliegt.
// Schreibt nur in module_status / module_version_history (RLS schützt Org-Scope).
import { useEffect, useRef } from "react";
import { useAuth } from "@/lib/auth";
import { syncModuleVersions } from "@/lib/moduleSync";

export function ModuleSyncMount() {
  const { membership } = useAuth();
  const orgId = membership?.organization_id;
  const ranFor = useRef<string | null>(null);

  useEffect(() => {
    if (!orgId) return;
    if (ranFor.current === orgId) return;
    ranFor.current = orgId;
    syncModuleVersions(orgId).catch((e) => {
      console.warn("[ModuleSyncMount] failed", e);
    });
  }, [orgId]);

  return null;
}
