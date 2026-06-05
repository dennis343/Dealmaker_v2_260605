// Klartext-Beschreibungen der System-Rollen für die Nutzerverwaltung.
// Wird sowohl in der Tabelle (Tooltip) als auch in der Rollen-Übersicht angezeigt.

export type RoleInfo = {
  summary: string;
  can: string[];
  cannot: string[];
  /** Vollständige Permission-Matrix: capability-Key → erlaubt? */
  matrix: Record<string, boolean>;
};

/** Capability-Katalog für die Permissions-Matrix. Stabile keys, deutsche Labels. */
export const CAPABILITY_GROUPS: {
  group: string;
  items: { key: string; label: string }[];
}[] = [
  {
    group: "Leads",
    items: [
      { key: "leads.view_all", label: "Alle Leads sehen" },
      { key: "leads.view_own", label: "Nur eigene Leads sehen" },
      { key: "leads.create", label: "Neue Leads anlegen" },
      { key: "leads.edit", label: "Leads bearbeiten" },
      { key: "leads.export", label: "Leads exportieren" },
      { key: "leads.sensitive", label: "Sensible Felder einsehen" },
      { key: "leads.debt_sum", label: "Schuldensumme einsehen" },
      { key: "leads.ip", label: "IP-Adressen einsehen" },
    ],
  },
  {
    group: "Notizen",
    items: [
      { key: "notes.read", label: "Notizen lesen" },
      { key: "notes.write", label: "Notizen schreiben/bearbeiten" },
    ],
  },
  {
    group: "Konfiguration",
    items: [
      { key: "pipeline.manage", label: "Pipeline & Scoring konfigurieren" },
      { key: "api.manage", label: "API-Keys & Webhooks verwalten" },
      { key: "audit.view", label: "Audit-Log einsehen" },
    ],
  },
  {
    group: "Verwaltung",
    items: [
      { key: "users.manage", label: "Nutzer einladen & Rollen vergeben" },
      { key: "billing.manage", label: "Tarife & Add-ons ändern" },
      { key: "org.owner", label: "Eigentümer-Aktionen (Org löschen)" },
    ],
  },
];

export const ALL_CAPABILITIES = CAPABILITY_GROUPS.flatMap((g) => g.items);

const allTrue = (): Record<string, boolean> =>
  Object.fromEntries(ALL_CAPABILITIES.map((c) => [c.key, true]));

export const ROLE_INFO: Record<string, RoleInfo> = {
  "Super Admin": {
    summary: "Voller Zugriff auf alles. Nur an absolute Vertrauenspersonen vergeben.",
    can: [
      "Alle Funktionen, Daten und Einstellungen nutzen",
      "Nutzer einladen, Rollen vergeben, Tarife ändern",
      "API-Keys, Webhooks und Audit-Log verwalten",
    ],
    cannot: ["Keine Einschränkungen"],
    matrix: { ...allTrue(), "leads.view_own": false }, // sieht alle, daher nicht "nur eigene"
  },
  Admin: {
    summary: "Verwaltet die Organisation im Tagesgeschäft, ohne Eigentümer-Rechte.",
    can: [
      "Nutzer einladen und Rollen zuweisen",
      "Pipeline, Scoring, API und Webhooks konfigurieren",
      "Leads anlegen, bearbeiten, exportieren, sensible Felder einsehen",
      "Audit-Log einsehen",
    ],
    cannot: [
      "Keine Tarif-/Add-on-Änderungen außerhalb des Admin-Bereichs",
      "Keine Owner-Aktionen wie Organisation löschen",
    ],
    matrix: {
      "leads.view_all": true,
      "leads.view_own": false,
      "leads.create": true,
      "leads.edit": true,
      "leads.export": true,
      "leads.sensitive": true,
      "leads.debt_sum": true,
      "leads.ip": true,
      "notes.read": true,
      "notes.write": true,
      "pipeline.manage": true,
      "api.manage": true,
      "audit.view": true,
      "users.manage": true,
      "billing.manage": false,
      "org.owner": false,
    },
  },
  "Sales Manager": {
    summary: "Steuert das Vertriebsteam und arbeitet operativ mit allen Leads.",
    can: [
      "Alle Leads sehen, anlegen, bearbeiten, exportieren",
      "Pipeline und Scoring pflegen",
      "Notizen erstellen und bearbeiten, sensible Felder + Schuldensumme sehen",
      "Audit-Log einsehen",
    ],
    cannot: [
      "Keine Nutzerverwaltung, keine Rollenvergabe",
      "Keine API-Keys, Webhooks oder Systemeinstellungen",
      "Kein Zugriff auf IP-Adressen",
    ],
    matrix: {
      "leads.view_all": true,
      "leads.view_own": false,
      "leads.create": true,
      "leads.edit": true,
      "leads.export": true,
      "leads.sensitive": true,
      "leads.debt_sum": true,
      "leads.ip": false,
      "notes.read": true,
      "notes.write": true,
      "pipeline.manage": true,
      "api.manage": false,
      "audit.view": true,
      "users.manage": false,
      "billing.manage": false,
      "org.owner": false,
    },
  },
  "Client Relations": {
    summary: "Closer / Mandatsbetreuung – arbeitet eng mit bestehenden Kunden.",
    can: [
      "Alle Leads sehen, anlegen, bearbeiten",
      "Notizen schreiben und bearbeiten, sensible Felder + Schuldensumme sehen",
    ],
    cannot: [
      "Kein Lead-Export",
      "Keine Pipeline-/Scoring-Änderungen",
      "Keine Nutzer-, API- oder Systemverwaltung",
    ],
    matrix: {
      "leads.view_all": true,
      "leads.view_own": false,
      "leads.create": true,
      "leads.edit": true,
      "leads.export": false,
      "leads.sensitive": true,
      "leads.debt_sum": true,
      "leads.ip": false,
      "notes.read": true,
      "notes.write": true,
      "pipeline.manage": false,
      "api.manage": false,
      "audit.view": false,
      "users.manage": false,
      "billing.manage": false,
      "org.owner": false,
    },
  },
  Closer: {
    summary: "Schließt Mandate ab, bearbeitet zugewiesene Fälle.",
    can: [
      "Alle Leads sehen und bearbeiten",
      "Sensible Felder und Schuldensumme einsehen",
      "Notizen schreiben und bearbeiten",
    ],
    cannot: [
      "Keine neuen Leads anlegen, kein Export",
      "Keine Pipeline-/Scoring-/Nutzer-Verwaltung",
    ],
    matrix: {
      "leads.view_all": true,
      "leads.view_own": false,
      "leads.create": false,
      "leads.edit": true,
      "leads.export": false,
      "leads.sensitive": true,
      "leads.debt_sum": true,
      "leads.ip": false,
      "notes.read": true,
      "notes.write": true,
      "pipeline.manage": false,
      "api.manage": false,
      "audit.view": false,
      "users.manage": false,
      "billing.manage": false,
      "org.owner": false,
    },
  },
  Setter: {
    summary: "Setzt Termine und qualifiziert neue Leads.",
    can: [
      "Eigene Leads sehen, neue Leads anlegen und bearbeiten",
      "Notizen schreiben",
    ],
    cannot: [
      "Keine Leads anderer Mitarbeiter sehen",
      "Keine sensiblen Felder, keine Schuldensumme",
      "Kein Export, keine Pipeline-/Nutzerverwaltung",
    ],
    matrix: {
      "leads.view_all": false,
      "leads.view_own": true,
      "leads.create": true,
      "leads.edit": true,
      "leads.export": false,
      "leads.sensitive": false,
      "leads.debt_sum": false,
      "leads.ip": false,
      "notes.read": true,
      "notes.write": true,
      "pipeline.manage": false,
      "api.manage": false,
      "audit.view": false,
      "users.manage": false,
      "billing.manage": false,
      "org.owner": false,
    },
  },
  Backoffice: {
    summary: "Administrative Bearbeitung ohne Vertriebszugriff auf sensible Daten.",
    can: ["Alle Leads sehen und bearbeiten", "Notizen lesen und schreiben"],
    cannot: [
      "Keine sensiblen Felder, keine Schuldensumme",
      "Kein Export, keine Pipeline-/Scoring-Änderungen",
      "Keine Nutzer-, API- oder Systemverwaltung",
    ],
    matrix: {
      "leads.view_all": true,
      "leads.view_own": false,
      "leads.create": false,
      "leads.edit": true,
      "leads.export": false,
      "leads.sensitive": false,
      "leads.debt_sum": false,
      "leads.ip": false,
      "notes.read": true,
      "notes.write": true,
      "pipeline.manage": false,
      "api.manage": false,
      "audit.view": false,
      "users.manage": false,
      "billing.manage": false,
      "org.owner": false,
    },
  },
  "Compliance Viewer": {
    summary: "Lese-Zugriff für Compliance & Datenschutz inklusive Audit-Log.",
    can: [
      "Alle Leads, sensible Felder, Schuldensumme und IP-Adressen einsehen",
      "Notizen lesen",
      "Audit-Log einsehen",
    ],
    cannot: [
      "Keine Bearbeitung, kein Anlegen, kein Export",
      "Keine Notizen schreiben",
      "Keine Konfigurations- oder Nutzerverwaltung",
    ],
    matrix: {
      "leads.view_all": true,
      "leads.view_own": false,
      "leads.create": false,
      "leads.edit": false,
      "leads.export": false,
      "leads.sensitive": true,
      "leads.debt_sum": true,
      "leads.ip": true,
      "notes.read": true,
      "notes.write": false,
      "pipeline.manage": false,
      "api.manage": false,
      "audit.view": true,
      "users.manage": false,
      "billing.manage": false,
      "org.owner": false,
    },
  },
  Viewer: {
    summary: "Reiner Lesezugriff auf Dashboard, Leads und Notizen.",
    can: ["Dashboard öffnen", "Alle Leads ansehen", "Notizen lesen"],
    cannot: [
      "Nichts anlegen, bearbeiten, löschen oder exportieren",
      "Keine sensiblen Felder oder Schuldensumme",
      "Keine Verwaltungsfunktionen",
    ],
    matrix: {
      "leads.view_all": true,
      "leads.view_own": false,
      "leads.create": false,
      "leads.edit": false,
      "leads.export": false,
      "leads.sensitive": false,
      "leads.debt_sum": false,
      "leads.ip": false,
      "notes.read": true,
      "notes.write": false,
      "pipeline.manage": false,
      "api.manage": false,
      "audit.view": false,
      "users.manage": false,
      "billing.manage": false,
      "org.owner": false,
    },
  },
  "Free User": {
    summary: "Eingeschränkter Lese-Zugriff – ideal für externe Beobachter.",
    can: ["Dashboard öffnen", "Alle Leads ansehen", "Notizen lesen"],
    cannot: [
      "Keine Bearbeitung, kein Export, keine Aktionen",
      "Keine sensiblen Felder oder Schuldensumme",
      "Keine Verwaltungsfunktionen",
    ],
    matrix: {
      "leads.view_all": true,
      "leads.view_own": false,
      "leads.create": false,
      "leads.edit": false,
      "leads.export": false,
      "leads.sensitive": false,
      "leads.debt_sum": false,
      "leads.ip": false,
      "notes.read": true,
      "notes.write": false,
      "pipeline.manage": false,
      "api.manage": false,
      "audit.view": false,
      "users.manage": false,
      "billing.manage": false,
      "org.owner": false,
    },
  },
};

export function getRoleInfo(name?: string | null): RoleInfo | null {
  if (!name) return null;
  return ROLE_INFO[name] ?? null;
}

/** Diff zwischen zwei Rollen: was kommt hinzu, was geht verloren. */
export function diffRolePermissions(
  fromName?: string | null,
  toName?: string | null,
): { gained: { key: string; label: string }[]; lost: { key: string; label: string }[] } {
  const from = getRoleInfo(fromName);
  const to = getRoleInfo(toName);
  const gained: { key: string; label: string }[] = [];
  const lost: { key: string; label: string }[] = [];
  for (const cap of ALL_CAPABILITIES) {
    const before = from?.matrix[cap.key] ?? false;
    const after = to?.matrix[cap.key] ?? false;
    if (!before && after) gained.push(cap);
    else if (before && !after) lost.push(cap);
  }
  return { gained, lost };
}
