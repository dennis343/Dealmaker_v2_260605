import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { useState, useEffect, useMemo } from "react";
import { toast } from "sonner";
import { Building2, User, MapPin, Globe } from "lucide-react";

interface Props {
  caseId: string;
  organizationId: string;
  /** 'view' = read-only summary, 'edit' = inline editing */
  mode?: "view" | "edit";
}

type FieldDef = {
  id: string;
  field_key: string;
  label: string;
  field_type: string;
  options: any;
  description: string | null;
  is_required: boolean;
  is_active: boolean;
  position: number;
};

type GroupKey = "contact" | "personal" | "business" | "online";

const GROUP_META: Record<GroupKey, { label: string; icon: any; hint: string }> = {
  contact:  { label: "Kontakt & Adresse",       icon: MapPin,    hint: "Wie erreiche ich den Lead?" },
  personal: { label: "Persönliches & Potenzial", icon: User,      hint: "Lebenssituation & Zahlungsfähigkeit" },
  business: { label: "Unternehmen",              icon: Building2, hint: "Falls juristische Person / B2B" },
  online:   { label: "Online & Sonstiges",       icon: Globe,     hint: "Profile, Quelle, Tags, Einwilligungen" },
};

const GROUP_ORDER: GroupKey[] = ["contact", "personal", "business", "online"];

/** Explicit key→group mapping. Future fields fall back to heuristics below. */
const KEY_GROUP: Record<string, GroupKey> = {
  // Contact & Adresse
  preferred_contact: "contact",
  best_time_to_call: "contact",
  language: "contact",
  address_street: "contact",
  address_zip: "contact",
  address_city: "contact",
  next_followup: "contact",
  // Persönliches & Potenzial
  birthday: "personal",
  marital_status: "personal",
  children_count: "personal",
  employment_status: "personal",
  monthly_income: "personal",
  housing_status: "personal",
  // Unternehmen
  industry: "business",
  company_name: "business",
  company_size: "business",
  annual_revenue: "business",
  // Online & Sonstiges
  linkedin_url: "online",
  website: "online",
  lead_source_detail: "online",
  referrer_name: "online",
  tags: "online",
  gdpr_consent: "online",
  marketing_opt_in: "online",
};

function inferGroup(d: FieldDef): GroupKey {
  if (KEY_GROUP[d.field_key]) return KEY_GROUP[d.field_key];
  const k = d.field_key.toLowerCase();
  const t = d.field_type;
  if (t === "url" || /linkedin|website|url|facebook|instagram|twitter|xing|youtube|social/.test(k)) return "online";
  if (/company|firma|industry|branche|revenue|umsatz|employees|mitarbeiter|b2b|ust|vat|tax/.test(k)) return "business";
  if (t === "email" || t === "phone" || /address|adresse|street|strasse|straße|zip|plz|city|ort|country|land|contact|kontakt|phone|mobile|tel|email|mail/.test(k)) return "contact";
  if (/consent|opt_in|opt-in|gdpr|dsgvo|marketing|tag|source|quelle|referrer|empfohlen|note|notiz/.test(k)) return "online";
  return "personal";
}

export function CustomFieldsCard({ caseId, organizationId, mode = "edit" }: Props) {
  const qc = useQueryClient();
  const [draft, setDraft] = useState<Record<string, any>>({});

  const { data: defs } = useQuery({
    queryKey: ["cfd", organizationId, "deal"],
    queryFn: async () => {
      const { data } = await supabase.from("custom_field_definitions")
        .select("*").eq("organization_id", organizationId).eq("entity", "deal")
        .eq("is_active", true).order("position");
      return (data ?? []) as FieldDef[];
    },
  });

  const { data: values } = useQuery({
    queryKey: ["cfv", caseId],
    queryFn: async () => {
      const { data } = await supabase.from("custom_field_values")
        .select("field_id, value").eq("entity", "deal").eq("entity_id", caseId);
      const map: Record<string, any> = {};
      (data ?? []).forEach((r: any) => { map[r.field_id] = r.value; });
      return map;
    },
  });

  useEffect(() => { if (values) setDraft(values); }, [values]);

  const grouped = useMemo(() => {
    const out: Record<GroupKey, FieldDef[]> = { contact: [], personal: [], business: [], online: [] };
    (defs ?? []).forEach((d) => out[inferGroup(d)].push(d));
    return out;
  }, [defs]);

  const filledByGroup = useMemo(() => {
    const out: Record<GroupKey, number> = { contact: 0, personal: 0, business: 0, online: 0 };
    GROUP_ORDER.forEach((g) => {
      out[g] = grouped[g].filter((d) => {
        const v = values?.[d.id];
        if (v === null || v === undefined || v === "") return false;
        if (Array.isArray(v) && v.length === 0) return false;
        return true;
      }).length;
    });
    return out;
  }, [grouped, values]);

  const save = useMutation({
    mutationFn: async () => {
      const rows = Object.entries(draft)
        .filter(([fid]) => defs?.some((d) => d.id === fid))
        .map(([field_id, value]) => ({
          organization_id: organizationId,
          field_id, entity: "deal" as const, entity_id: caseId,
          value: value === "" || value === undefined ? null : value,
        }));
      if (!rows.length) return;
      const { error } = await supabase.from("custom_field_values")
        .upsert(rows, { onConflict: "field_id,entity_id" });
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Felder gespeichert"); qc.invalidateQueries({ queryKey: ["cfv", caseId] }); },
    onError: (e: any) => toast.error(e.message),
  });

  if (!defs?.length) return null;

  if (mode === "view") {
    return (
      <Card className="p-5 lg:col-span-2">
        <h2 className="font-serif text-lg mb-3">Weitere Felder</h2>
        <Accordion type="multiple" defaultValue={GROUP_ORDER.filter((g) => filledByGroup[g] > 0)}>
          {GROUP_ORDER.map((g) => {
            const list = grouped[g];
            if (!list.length) return null;
            const Icon = GROUP_META[g].icon;
            return (
              <AccordionItem key={g} value={g}>
                <AccordionTrigger>
                  <span className="flex items-center gap-2">
                    <Icon className="h-4 w-4 text-muted-foreground" />
                    <span>{GROUP_META[g].label}</span>
                    <Badge variant="outline" className="ml-1 text-[10px]">{filledByGroup[g]}/{list.length}</Badge>
                  </span>
                </AccordionTrigger>
                <AccordionContent>
                  <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-sm">
                    {list.map((d) => {
                      const v = values?.[d.id];
                      return (
                        <div key={d.id} className="flex gap-2">
                          <dt className="w-40 text-muted-foreground shrink-0">{d.label}</dt>
                          <dd className="break-words min-w-0">{formatValue(v, d) || "—"}</dd>
                        </div>
                      );
                    })}
                  </dl>
                </AccordionContent>
              </AccordionItem>
            );
          })}
        </Accordion>
      </Card>
    );
  }

  return (
    <Card className="p-3 sm:p-5 lg:col-span-2">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-2">
        <div>
          <h2 className="font-serif text-lg leading-tight">Weitere Felder</h2>
          <p className="text-xs text-muted-foreground hidden sm:block">Sortiert nach Themen — klappe nur das auf, was du gerade brauchst.</p>
        </div>
        <Button size="sm" onClick={() => save.mutate()} disabled={save.isPending} className="w-full sm:w-auto h-9">
          {save.isPending ? "Speichern …" : "Speichern"}
        </Button>
      </div>
      <Accordion
        type="multiple"
        defaultValue={(() => {
          const open = GROUP_ORDER.filter((g) => filledByGroup[g] > 0);
          return open.length ? open : ["contact"];
        })()}
      >
        {GROUP_ORDER.map((g) => {
          const list = grouped[g];
          if (!list.length) return null;
          const Icon = GROUP_META[g].icon;
          return (
            <AccordionItem key={g} value={g}>
              <AccordionTrigger className="py-3 text-sm sm:text-base hover:no-underline">
                <span className="flex items-center gap-2 flex-wrap text-left">
                  <Icon className="h-4 w-4 text-muted-foreground shrink-0" />
                  <span className="font-medium">{GROUP_META[g].label}</span>
                  <Badge variant="outline" className="text-[10px] h-5 px-1.5">{filledByGroup[g]}/{list.length}</Badge>
                  <span className="text-xs text-muted-foreground hidden md:inline">· {GROUP_META[g].hint}</span>
                </span>
              </AccordionTrigger>
              <AccordionContent>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                  {list.map((d) => (
                    <FieldEditor key={d.id} def={d}
                      value={draft[d.id]}
                      onChange={(v) => setDraft((s) => ({ ...s, [d.id]: v }))} />
                  ))}
                </div>
              </AccordionContent>
            </AccordionItem>
          );
        })}
      </Accordion>
    </Card>
  );
}

function formatValue(v: any, d: FieldDef): string {
  if (v === null || v === undefined || v === "") return "";
  if (d.field_type === "boolean") return v ? "Ja" : "Nein";
  if (d.field_type === "multi_select" && Array.isArray(v)) return v.join(", ");
  if (d.field_type === "currency" && typeof v === "number") return `${v.toLocaleString("de-DE")} €`;
  if (d.field_type === "date" || d.field_type === "datetime") {
    try { return new Date(v).toLocaleString("de-DE"); } catch { return String(v); }
  }
  return String(v);
}

function FieldEditor({ def, value, onChange }: { def: FieldDef; value: any; onChange: (v: any) => void }) {
  const id = `cf_${def.id}`;
  const opts = Array.isArray(def.options) ? def.options : [];
  const common = (
    <div className="flex items-center gap-2">
      <Label htmlFor={id}>{def.label}</Label>
      {def.is_required && <Badge variant="outline" className="text-[10px]">Pflicht</Badge>}
    </div>
  );

  const wrap = (children: React.ReactNode) => (
    <div className={def.field_type === "textarea" ? "md:col-span-2 space-y-1.5" : "space-y-1.5"}>
      {common}
      {children}
      {def.description && <p className="text-xs text-muted-foreground">{def.description}</p>}
    </div>
  );

  switch (def.field_type) {
    case "textarea":
      return wrap(<Textarea id={id} rows={3} value={value ?? ""} onChange={(e) => onChange(e.target.value)} />);
    case "number":
    case "currency":
      return wrap(<Input id={id} type="number" inputMode="decimal" value={value ?? ""} onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))} />);
    case "date":
      return wrap(<Input id={id} type="date" value={value ?? ""} onChange={(e) => onChange(e.target.value || null)} />);
    case "datetime":
      return wrap(<Input id={id} type="datetime-local" value={value ?? ""} onChange={(e) => onChange(e.target.value || null)} />);
    case "boolean":
      return wrap(<div className="flex h-9 items-center"><Switch checked={!!value} onCheckedChange={onChange} /></div>);
    case "select":
      return wrap(
        <Select value={value ?? ""} onValueChange={(v) => onChange(v || null)}>
          <SelectTrigger id={id}><SelectValue placeholder="—" /></SelectTrigger>
          <SelectContent>{opts.map((o: string) => <SelectItem key={o} value={o}>{o}</SelectItem>)}</SelectContent>
        </Select>
      );
    case "multi_select":
      return wrap(
        <div className="flex flex-wrap gap-1.5">
          {opts.map((o: string) => {
            const sel = Array.isArray(value) && value.includes(o);
            return (
              <Badge key={o} variant={sel ? "default" : "outline"}
                className="cursor-pointer" onClick={() => {
                  const arr = Array.isArray(value) ? value : [];
                  onChange(sel ? arr.filter((x) => x !== o) : [...arr, o]);
                }}>{o}</Badge>
            );
          })}
        </div>
      );
    case "email":
      return wrap(<Input id={id} type="email" inputMode="email" value={value ?? ""} onChange={(e) => onChange(e.target.value || null)} />);
    case "phone":
      return wrap(<Input id={id} type="tel" inputMode="tel" value={value ?? ""} onChange={(e) => onChange(e.target.value || null)} />);
    case "url":
      return wrap(<Input id={id} type="url" inputMode="url" value={value ?? ""} onChange={(e) => onChange(e.target.value || null)} />);
    default:
      return wrap(<Input id={id} value={value ?? ""} onChange={(e) => onChange(e.target.value || null)} />);
  }
}
