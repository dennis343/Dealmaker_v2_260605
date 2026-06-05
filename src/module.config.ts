// Master-Versionen aller Module dieser Template-Instanz.
// Wird beim App-Start mit module_status synchronisiert (siehe moduleSync.ts).
// Beim Bump landet ein Eintrag in module_version_history.
export const MODULE_VERSIONS = {
  core:              "1.0.0",
  telephony:         "1.0.0",
  call_intelligence: "1.0.0",
  analytics:         "1.0.0",
  outreach:          "1.0.0",
  whitelabel:        "1.0.0",
} as const;

export const MODULE_META: Record<string, { label: string; desc: string }> = {
  core:              { label: "Kern-CRM",            desc: "Leads, Pipeline, Aufgaben, Kalender" },
  telephony:         { label: "Telefonie",            desc: "Twilio, Fonio, Aufzeichnung, Geräte" },
  call_intelligence: { label: "Live Coach",           desc: "KI-Coaching, Playbooks, Persönlichkeit" },
  analytics:         { label: "Marketing Analytics",  desc: "Attribution, ROAS, Kampagnen" },
  outreach:          { label: "Power Dialer",             desc: "Power Dialer, KI-Erstanruf, Kampagnen" },
  whitelabel:        { label: "Instanz-Setup",        desc: "Branding, Onboarding, Konfiguration" },
};

export type ModuleName = keyof typeof MODULE_VERSIONS;
