// useIsDemoUser — kleiner Helper, der zentral prüft, ob der aktuell eingeloggte
// Nutzer in der Demo-Rolle sitzt. Damit lassen sich UI-Hinweise, Read-only-
// Guards und das Auto-Logout an genau einer Stelle steuern.
import { useAuth } from "@/lib/auth";

export function useIsDemoUser(): boolean {
  const { membership } = useAuth();
  if (!membership) return false;
  if (membership.role_name === "Demo-User") return true;
  // Zusätzlich am Permission-Flag erkennen, falls die Rolle einmal umbenannt wird.
  return Array.isArray(membership.permissions) && membership.permissions.includes("demo_mode");
}
