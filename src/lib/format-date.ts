/**
 * Einheitliche Datums-/Zeit-Formatierung in mitteleuropäischer Zeit
 * (Europe/Berlin), unabhängig davon, in welcher Zeitzone der Browser oder
 * der Server gerade läuft. Edge Functions auf Supabase laufen z. B. in UTC,
 * wodurch Zeiten ohne expliziten timeZone um zwei Stunden falsch angezeigt
 * würden.
 */
const TZ = "Europe/Berlin";

export function formatDateTimeCET(input: string | number | Date | null | undefined): string {
  if (!input) return "—";
  const d = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("de-DE", { timeZone: TZ });
}

export function formatDateCET(input: string | number | Date | null | undefined): string {
  if (!input) return "—";
  const d = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("de-DE", { timeZone: TZ });
}

export function formatTimeCET(input: string | number | Date | null | undefined): string {
  if (!input) return "—";
  const d = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleTimeString("de-DE", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });
}

/** YYYY-MM-DD-Schlüssel (Kalendertag in Europe/Berlin) zum Gruppieren. */
export function dayKeyCET(input: string | number | Date): string {
  const d = input instanceof Date ? input : new Date(input);
  // de-DE liefert tt.mm.jjjj — wir wandeln in ISO-artiges jjjj-mm-tt.
  const parts = new Intl.DateTimeFormat("de-DE", {
    timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}
