// Hilfsfunktion: Filtert eine Liste von Skripten nach Freigaben (call_script_assignments).
// Wenn für ein Skript keine Zuweisung existiert, ist es für alle Org-Mitglieder sichtbar.
// Sonst muss der User entweder direkt zugewiesen sein oder eine Rolle haben, die zugewiesen wurde.
export type ScriptAssignment = {
  script_id: string;
  role_id: string | null;
  user_id: string | null;
};

export function filterAccessibleScripts<T extends { id: string }>(
  scripts: T[],
  assignments: ScriptAssignment[],
  currentUserId: string | null | undefined,
  currentRoleId: string | null | undefined,
): T[] {
  if (!scripts?.length) return [];
  const byScript = new Map<string, ScriptAssignment[]>();
  for (const a of assignments ?? []) {
    const arr = byScript.get(a.script_id) ?? [];
    arr.push(a);
    byScript.set(a.script_id, arr);
  }
  return scripts.filter((s) => {
    const list = byScript.get(s.id);
    if (!list || list.length === 0) return true;
    return list.some(
      (a) =>
        (a.user_id && a.user_id === currentUserId) ||
        (a.role_id && a.role_id === currentRoleId),
    );
  });
}
