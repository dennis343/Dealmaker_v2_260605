// Client-safe shared schema and types for the Data Portal (Import/Export).
import { z } from "zod";

export const ImportEntity = z.enum([
  "leads",
  "deals",
  "activities",
  "tasks",
  "notes",
  "companies",
  "users",
]);
export type ImportEntity = z.infer<typeof ImportEntity>;

export const Transform = z.enum([
  "trim",
  "lower",
  "upper",
  "phone_normalize",
  "date_parse_de",
  "date_parse_iso",
]);
export type Transform = z.infer<typeof Transform>;

export const MergeStrategy = z.enum(["first_non_empty", "concat", "array_append"]);
export type MergeStrategy = z.infer<typeof MergeStrategy>;

export const MappingTarget = z.object({
  sources: z
    .array(
      z.object({
        header: z.string().min(1).max(255),
        transforms: z.array(Transform).max(6).optional(),
      }),
    )
    .min(1),
  merge: MergeStrategy.optional(),
  separator: z.string().max(8).optional(),
});
export type MappingTarget = z.infer<typeof MappingTarget>;

export const Mapping = z.object({
  targets: z.record(z.string().min(1).max(64), MappingTarget),
  ignored: z.array(z.string()).default([]),
});
export type Mapping = z.infer<typeof Mapping>;

export const Dedupe = z.object({
  matchKey: z.enum(["email", "phone", "external_id", "name_company", "none"]).default("email"),
  conflict: z
    .enum(["skip", "update_fill", "update_overwrite", "create_new"])
    .default("update_fill"),
});
export type Dedupe = z.infer<typeof Dedupe>;

// Target-field catalogue per entity. Importer renders Combobox options from this
// plus existing custom fields for the entity.
export type TargetFieldDef = {
  key: string;
  label: string;
  type: "string" | "email" | "phone" | "number" | "date" | "boolean";
  required?: boolean;
  synonyms?: string[];
};

export const TARGET_FIELDS: Record<ImportEntity, TargetFieldDef[]> = {
  leads: [
    { key: "first_name", label: "Vorname", type: "string", synonyms: ["vorname", "first", "firstname", "given name"] },
    { key: "last_name", label: "Nachname", type: "string", synonyms: ["nachname", "last", "lastname", "surname", "familienname"] },
    { key: "full_name", label: "Voller Name", type: "string", synonyms: ["name", "fullname", "kontakt", "kunde"] },
    { key: "email", label: "E-Mail", type: "email", synonyms: ["email", "e-mail", "mail", "mailadresse"] },
    { key: "phone", label: "Telefon", type: "phone", synonyms: ["phone", "tel", "telefon", "mobil", "handy", "rufnummer"] },
    { key: "city", label: "Ort/Stadt", type: "string", synonyms: ["city", "stadt", "ort", "wohnort"] },
    { key: "country", label: "Land", type: "string", synonyms: ["country", "land", "staat"] },
    { key: "age", label: "Alter", type: "number", synonyms: ["age", "alter"] },
    { key: "title", label: "Lead-Titel (Deal)", type: "string", synonyms: ["title", "betreff", "subject", "thema"] },
    { key: "debt_amount", label: "Forderungsbetrag (Deal)", type: "number", synonyms: ["amount", "betrag", "summe", "wert", "value"] },
    { key: "external_id", label: "Externe ID (Match)", type: "string", synonyms: ["id", "external_id", "ref", "referenz"] },
    { key: "free_text", label: "Freitext / Notiz", type: "string", synonyms: ["notes", "notiz", "kommentar", "beschreibung"] },
  ],
  deals: [
    { key: "title", label: "Titel", type: "string", required: true },
    { key: "debt_amount", label: "Wert", type: "number" },
    { key: "stage_name", label: "Stage (Name)", type: "string" },
    { key: "contact_email", label: "Kontakt-E-Mail (Match)", type: "email" },
    { key: "external_id", label: "Externe ID", type: "string" },
  ],
  activities: [
    { key: "occurred_at", label: "Zeitpunkt", type: "date", required: true },
    { key: "type", label: "Typ", type: "string" },
    { key: "subject", label: "Betreff", type: "string" },
    { key: "body", label: "Text", type: "string" },
    { key: "contact_email", label: "Kontakt-E-Mail", type: "email" },
  ],
  tasks: [
    { key: "title", label: "Titel", type: "string", required: true },
    { key: "due_at", label: "Fällig am", type: "date" },
    { key: "description", label: "Beschreibung", type: "string" },
    { key: "contact_email", label: "Kontakt-E-Mail", type: "email" },
  ],
  notes: [
    { key: "body", label: "Text", type: "string", required: true },
    { key: "contact_email", label: "Kontakt-E-Mail", type: "email" },
    { key: "created_at_external", label: "Erstellt am (Quelle)", type: "date" },
  ],
  companies: [
    { key: "name", label: "Firmenname", type: "string", required: true },
    { key: "website", label: "Website", type: "string" },
    { key: "industry", label: "Branche", type: "string" },
  ],
  users: [
    { key: "email", label: "E-Mail", type: "email", required: true },
    { key: "full_name", label: "Voller Name", type: "string" },
    { key: "role_name", label: "Rolle", type: "string" },
  ],
};

export const EXPORT_ENTITY_LABEL: Record<ImportEntity, string> = {
  leads: "Leads / Kontakte",
  deals: "Deals",
  activities: "Aktivitäten",
  tasks: "Aufgaben",
  notes: "Notizen",
  companies: "Unternehmen",
  users: "Benutzer",
};
