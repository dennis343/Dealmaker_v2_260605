// Minimal RFC5545 ICS builder (single VEVENT) – enough for Outlook/Google import.
function fmt(d: Date) {
  // YYYYMMDDTHHmmssZ
  return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}
function esc(s: string | null | undefined) {
  return (s ?? "").replace(/[\\,;]/g, (m) => "\\" + m).replace(/\n/g, "\\n");
}

export function buildICS(opts: {
  uid: string;
  summary: string;
  description?: string | null;
  start: string | Date;
  end: string | Date;
  location?: string | null;
  url?: string | null;
}) {
  const start = typeof opts.start === "string" ? new Date(opts.start) : opts.start;
  const end = typeof opts.end === "string" ? new Date(opts.end) : opts.end;
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Anwalt CRM//DE",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${opts.uid}@anwalt-crm`,
    `DTSTAMP:${fmt(new Date())}`,
    `DTSTART:${fmt(start)}`,
    `DTEND:${fmt(end)}`,
    `SUMMARY:${esc(opts.summary)}`,
    opts.description ? `DESCRIPTION:${esc(opts.description)}` : "",
    opts.location ? `LOCATION:${esc(opts.location)}` : "",
    opts.url ? `URL:${esc(opts.url)}` : "",
    "END:VEVENT",
    "END:VCALENDAR",
  ].filter(Boolean);
  return lines.join("\r\n");
}

export function downloadICS(filename: string, ics: string) {
  const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
