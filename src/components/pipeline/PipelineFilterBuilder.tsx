import { useMemo, useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Filter, Plus, Trash2, X } from "lucide-react";

export type FilterRule = {
  id: string;
  field: string;
  op: string;
  value: string;
};

export type FilterState = {
  combinator: "AND" | "OR";
  rules: FilterRule[];
};

export const EMPTY_FILTER: FilterState = { combinator: "AND", rules: [] };

type Stage = { id: string; name: string };
type Owner = { id: string; label: string };

type FieldDef = {
  key: string;
  label: string;
  type: "string" | "number" | "enum" | "stage" | "owner" | "date-rel";
  options?: { value: string; label: string }[];
};

const FIELDS: FieldDef[] = [
  { key: "title", label: "Titel", type: "string" },
  { key: "contact_name", label: "Kontakt: Name", type: "string" },
  { key: "contact_email", label: "Kontakt: E-Mail", type: "string" },
  { key: "contact_phone", label: "Kontakt: Telefon", type: "string" },
  { key: "lead_score", label: "Lead-Score", type: "number" },
  {
    key: "lead_score_label",
    label: "Bewertung",
    type: "enum",
    options: [
      { value: "cold", label: "Kalt" },
      { value: "warm", label: "Warm" },
      { value: "hot", label: "Heiß" },
      { value: "critical", label: "Kritisch" },
    ],
  },
  { key: "stage_id", label: "Phase", type: "stage" },
  { key: "debt_amount", label: "Schuldenhöhe (€)", type: "number" },
  { key: "debt_country", label: "Land", type: "string" },
  {
    key: "urgency_level",
    label: "Dringlichkeit",
    type: "enum",
    options: [
      { value: "low", label: "Niedrig" },
      { value: "medium", label: "Mittel" },
      { value: "high", label: "Hoch" },
      { value: "critical", label: "Kritisch" },
    ],
  },
  { key: "owner_id", label: "Inhaber", type: "owner" },
  { key: "call_attempt_count", label: "Anrufversuche", type: "number" },
  { key: "days_since_last_contact", label: "Tage seit letztem Kontakt", type: "number" },
];

const OPS_STRING = [
  { value: "contains", label: "enthält" },
  { value: "not_contains", label: "enthält nicht" },
  { value: "equals", label: "ist gleich" },
  { value: "not_equals", label: "ist ungleich" },
  { value: "is_empty", label: "ist leer" },
  { value: "is_not_empty", label: "ist nicht leer" },
];
const OPS_NUMBER = [
  { value: "eq", label: "=" },
  { value: "neq", label: "≠" },
  { value: "gt", label: ">" },
  { value: "gte", label: "≥" },
  { value: "lt", label: "<" },
  { value: "lte", label: "≤" },
  { value: "is_empty", label: "ist leer" },
  { value: "is_not_empty", label: "ist nicht leer" },
];
const OPS_ENUM = [
  { value: "equals", label: "ist" },
  { value: "not_equals", label: "ist nicht" },
];

function opsFor(field: FieldDef) {
  switch (field.type) {
    case "string": return OPS_STRING;
    case "number":
    case "date-rel": return OPS_NUMBER;
    default: return OPS_ENUM;
  }
}

function getFieldValue(deal: any, key: string): any {
  switch (key) {
    case "contact_name": return deal.contacts?.full_name ?? "";
    case "contact_email": return deal.contacts?.email ?? "";
    case "contact_phone": return deal.contacts?.phone ?? "";
    case "days_since_last_contact": {
      const t = deal.last_contact_attempt_at ?? deal.last_successful_contact_at;
      if (!t) return null;
      return Math.floor((Date.now() - new Date(t).getTime()) / 86400000);
    }
    default: return deal[key];
  }
}

function evalRule(deal: any, rule: FilterRule): boolean {
  const field = FIELDS.find((f) => f.key === rule.field);
  if (!field) return true;
  const raw = getFieldValue(deal, rule.field);
  const v = rule.value;
  if (rule.op === "is_empty") return raw == null || raw === "";
  if (rule.op === "is_not_empty") return !(raw == null || raw === "");
  if (field.type === "number" || field.type === "date-rel") {
    const a = Number(raw ?? NaN);
    const b = Number(v);
    if (Number.isNaN(b)) return true;
    if (Number.isNaN(a)) return false;
    switch (rule.op) {
      case "eq": return a === b;
      case "neq": return a !== b;
      case "gt": return a > b;
      case "gte": return a >= b;
      case "lt": return a < b;
      case "lte": return a <= b;
    }
    return true;
  }
  const s = String(raw ?? "").toLowerCase();
  const t = String(v ?? "").toLowerCase();
  switch (rule.op) {
    case "contains": return s.includes(t);
    case "not_contains": return !s.includes(t);
    case "equals": return s === t;
    case "not_equals": return s !== t;
  }
  return true;
}

export function applyFilter(deals: any[], state: FilterState): any[] {
  const rules = state.rules.filter((r) => r.field && r.op);
  if (!rules.length) return deals;
  return deals.filter((d) => {
    if (state.combinator === "AND") return rules.every((r) => evalRule(d, r));
    return rules.some((r) => evalRule(d, r));
  });
}

export function activeRuleCount(state: FilterState) {
  return state.rules.filter((r) => r.field && r.op && (r.value !== "" || r.op === "is_empty" || r.op === "is_not_empty")).length;
}

const STORAGE_KEY = "pipelineFilterV1";

export function loadFilter(): FilterState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return EMPTY_FILTER;
    const p = JSON.parse(raw);
    if (p && Array.isArray(p.rules) && (p.combinator === "AND" || p.combinator === "OR")) return p;
  } catch {}
  return EMPTY_FILTER;
}

function saveFilter(s: FilterState) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(s)); } catch {}
}

function newRule(): FilterRule {
  return { id: Math.random().toString(36).slice(2, 10), field: "lead_score", op: "gte", value: "" };
}

export function PipelineFilterBuilder({
  state,
  onChange,
  stages,
  owners,
}: {
  state: FilterState;
  onChange: (s: FilterState) => void;
  stages: Stage[];
  owners: Owner[];
}) {
  const [open, setOpen] = useState(false);
  const count = activeRuleCount(state);

  useEffect(() => { saveFilter(state); }, [state]);

  const update = (next: FilterState) => onChange(next);
  const updateRule = (id: string, patch: Partial<FilterRule>) => {
    update({ ...state, rules: state.rules.map((r) => (r.id === id ? { ...r, ...patch } : r)) });
  };
  const addRule = () => update({ ...state, rules: [...state.rules, newRule()] });
  const removeRule = (id: string) => update({ ...state, rules: state.rules.filter((r) => r.id !== id) });
  const clearAll = () => update(EMPTY_FILTER);

  const valueOptions = useMemo(() => ({
    stages: stages.map((s) => ({ value: s.id, label: s.name })),
    owners: owners.map((o) => ({ value: o.id, label: o.label })),
  }), [stages, owners]);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button size="sm" variant="outline" className="h-7">
          <Filter className="h-3.5 w-3.5 mr-1.5" />
          Filter
          {count > 0 && <Badge variant="secondary" className="ml-1.5 h-4 px-1.5 text-[10px]">{count}</Badge>}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(560px,calc(100vw-2rem))] p-3">
        <div className="flex items-center justify-between mb-3">
          <div className="text-sm font-medium">Filter</div>
          <div className="flex items-center gap-1.5">
            <span className="text-xs text-muted-foreground">Verknüpfung:</span>
            <div className="inline-flex rounded-md border bg-background p-0.5">
              <Button
                size="sm"
                variant={state.combinator === "AND" ? "default" : "ghost"}
                className="h-6 px-2 text-xs"
                onClick={() => update({ ...state, combinator: "AND" })}
              >UND</Button>
              <Button
                size="sm"
                variant={state.combinator === "OR" ? "default" : "ghost"}
                className="h-6 px-2 text-xs"
                onClick={() => update({ ...state, combinator: "OR" })}
              >ODER</Button>
            </div>
          </div>
        </div>

        <div className="space-y-2 max-h-[50vh] overflow-y-auto pr-1">
          {state.rules.length === 0 && (
            <div className="text-xs text-muted-foreground text-center py-6 border-2 border-dashed rounded">
              Noch keine Filter — füge unten eine Bedingung hinzu.
            </div>
          )}
          {state.rules.map((r, idx) => {
            const field = FIELDS.find((f) => f.key === r.field) ?? FIELDS[0];
            const ops = opsFor(field);
            const needsValue = r.op !== "is_empty" && r.op !== "is_not_empty";
            return (
              <div key={r.id} className="flex items-start gap-1.5">
                <div className="w-10 shrink-0 pt-1.5 text-[10px] uppercase tracking-wider text-muted-foreground text-center">
                  {idx === 0 ? "wo" : state.combinator === "AND" ? "und" : "oder"}
                </div>
                <Select value={r.field} onValueChange={(v) => {
                  const nf = FIELDS.find((f) => f.key === v)!;
                  const nops = opsFor(nf);
                  updateRule(r.id, { field: v, op: nops[0].value, value: "" });
                }}>
                  <SelectTrigger className="h-8 text-xs w-[150px]"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {FIELDS.map((f) => <SelectItem key={f.key} value={f.key}>{f.label}</SelectItem>)}
                  </SelectContent>
                </Select>
                <Select value={r.op} onValueChange={(v) => updateRule(r.id, { op: v })}>
                  <SelectTrigger className="h-8 text-xs w-[130px]"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {ops.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
                  </SelectContent>
                </Select>
                <div className="flex-1 min-w-0">
                  {needsValue ? (
                    field.type === "enum" ? (
                      <Select value={r.value} onValueChange={(v) => updateRule(r.id, { value: v })}>
                        <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="Wert wählen" /></SelectTrigger>
                        <SelectContent>
                          {field.options!.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    ) : field.type === "stage" ? (
                      <Select value={r.value} onValueChange={(v) => updateRule(r.id, { value: v })}>
                        <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="Phase wählen" /></SelectTrigger>
                        <SelectContent>
                          {valueOptions.stages.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    ) : field.type === "owner" ? (
                      <Select value={r.value} onValueChange={(v) => updateRule(r.id, { value: v })}>
                        <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="Inhaber wählen" /></SelectTrigger>
                        <SelectContent>
                          {valueOptions.owners.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    ) : (
                      <Input
                        className="h-8 text-xs"
                        type={field.type === "number" || field.type === "date-rel" ? "number" : "text"}
                        value={r.value}
                        onChange={(e) => updateRule(r.id, { value: e.target.value })}
                        placeholder="Wert"
                      />
                    )
                  ) : (
                    <div className="h-8" />
                  )}
                </div>
                <Button size="icon" variant="ghost" className="h-8 w-8 shrink-0" onClick={() => removeRule(r.id)}>
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            );
          })}
        </div>

        <div className="flex items-center justify-between mt-3 pt-3 border-t">
          <Button size="sm" variant="outline" className="h-7 text-xs" onClick={addRule}>
            <Plus className="h-3.5 w-3.5 mr-1" /> Bedingung
          </Button>
          {state.rules.length > 0 && (
            <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={clearAll}>
              <X className="h-3.5 w-3.5 mr-1" /> Zurücksetzen
            </Button>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
