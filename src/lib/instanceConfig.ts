// Org-scoped Instanz-Konfiguration aus public.settings.
// Lädt alle Branding-/Onboarding-Keys gebündelt und cached pro Org.
import { supabase } from "@/integrations/supabase/client";

export interface IndustryConfig {
  pipelineStages: string[];
  leadFieldSchema: Array<{ key: string; label: string; type: string; options?: string[] }>;
  callIntelligencePrompt: string;
  objectionTypes: string[];
  scoringRules: Record<string, number>;
  playbookTemplates?: Array<{ type: string; triggers: string[]; responses: string[] }>;
}

export const DEFAULT_INDUSTRY_CONFIG: IndustryConfig = {
  pipelineStages: ["Neu", "Qualifiziert", "Erstgespräch", "Angebot", "Verhandlung", "Gewonnen", "Verloren"],
  leadFieldSchema: [
    { key: "company", label: "Unternehmen", type: "text" },
    { key: "company_size", label: "Unternehmensgröße", type: "select", options: ["1–10", "11–50", "51–200", "201–500", "500+"] },
    { key: "decision_maker", label: "Entscheider?", type: "boolean" },
    { key: "budget", label: "Budget (€)", type: "number" },
    { key: "urgent", label: "Dringend", type: "boolean" },
  ],
  callIntelligencePrompt:
    "Du analysierst B2B-Beratungsgespräche. Erkenne Entscheidungsbereitschaft und Handlungsbedarf. Typische Einwände: Zu teuer, kein Budget, intern abstimmen.",
  objectionTypes: ["Preis", "Timing", "Interne Abstimmung", "Wettbewerb", "ROI"],
  scoringRules: { decision_maker_true: 30, budget_10k_plus: 25, urgent_bonus: 15 },
};

export interface InstanceConfig {
  instanceName: string;
  instanceSubtitle: string | null;
  plan: string;
  brandLogoUrl: string | null;
  brandColorPrimary: string;
  brandColorAccent: string;
  brandAppTitle: string;
  onboardingDone: boolean;
  industryConfig: IndustryConfig;
}

const cache = new Map<string, InstanceConfig>();

const SETTING_KEYS = [
  "instance_name", "instance_subtitle", "instance_plan",
  "brand_logo_url", "brand_color_primary", "brand_color_accent", "brand_app_title",
  "onboarding_done", "industry_config",
] as const;

export async function loadInstanceConfig(orgId: string, force = false): Promise<InstanceConfig> {
  if (!force) {
    const c = cache.get(orgId);
    if (c) return c;
  }
  const { data } = await supabase
    .from("settings")
    .select("key, value")
    .eq("organization_id", orgId)
    .in("key", SETTING_KEYS as unknown as string[]);

  const m: Record<string, unknown> = {};
  (data ?? []).forEach((r) => { m[r.key] = r.value; });

  const cfg: InstanceConfig = {
    instanceName:      (m.instance_name as string)       ?? "Dealmaker CRM",
    instanceSubtitle:  (m.instance_subtitle as string)   ?? null,
    plan:              (m.instance_plan as string)       ?? "starter",
    brandLogoUrl:      (m.brand_logo_url as string)      ?? null,
    brandColorPrimary: (m.brand_color_primary as string) ?? "#0B1525",
    brandColorAccent:  (m.brand_color_accent as string)  ?? "#C9952A",
    brandAppTitle:     (m.brand_app_title as string)     ?? "Dealmaker CRM",
    onboardingDone:    Boolean(m.onboarding_done),
    industryConfig:
      m.industry_config && typeof m.industry_config === "object" && Object.keys(m.industry_config as object).length > 0
        ? (m.industry_config as IndustryConfig)
        : DEFAULT_INDUSTRY_CONFIG,
  };
  cache.set(orgId, cfg);
  return cfg;
}

const KEY_MAP: Record<keyof InstanceConfig, string> = {
  instanceName:      "instance_name",
  instanceSubtitle:  "instance_subtitle",
  plan:              "instance_plan",
  brandLogoUrl:      "brand_logo_url",
  brandColorPrimary: "brand_color_primary",
  brandColorAccent:  "brand_color_accent",
  brandAppTitle:     "brand_app_title",
  onboardingDone:    "onboarding_done",
  industryConfig:    "industry_config",
};

export async function saveInstanceConfig(orgId: string, updates: Partial<InstanceConfig>): Promise<void> {
  const rows = (Object.keys(updates) as Array<keyof InstanceConfig>)
    .filter((k) => k in KEY_MAP)
    .map((k) => ({ organization_id: orgId, key: KEY_MAP[k], value: (updates[k] ?? null) as never }));
  if (rows.length === 0) return;
  const { error } = await supabase
    .from("settings")
    .upsert(rows as never, { onConflict: "organization_id,key" });
  if (error) throw error;
  cache.delete(orgId);
}

export function clearInstanceConfigCache(orgId?: string) {
  if (orgId) cache.delete(orgId);
  else cache.clear();
}
