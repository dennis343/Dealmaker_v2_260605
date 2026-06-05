// Server-only helpers for the Data Portal. Parses CSV/XLSX/JSON, applies
// mapping + transforms, dedupes and writes to leads (and other entities).
//
// NEVER import this from client code — it pulls supabaseAdmin (service role).
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import Papa from "papaparse";
import ExcelJS from "exceljs";
import { parse as parseDate, isValid as isValidDate } from "date-fns";
import type { ImportEntity, Mapping, Dedupe, Transform } from "./schema";
import { TARGET_FIELDS } from "./schema";

const MAX_BYTES = 20 * 1024 * 1024;

export type ParsedFile = {
  headers: string[];
  rows: Record<string, string>[];
  totalRows: number;
};

export async function downloadSourceFile(path: string): Promise<{ buffer: Buffer; name: string }> {
  const { data, error } = await supabaseAdmin.storage.from("imports").download(path);
  if (error || !data) throw new Error(`Datei konnte nicht geladen werden: ${error?.message ?? "leer"}`);
  const ab = await data.arrayBuffer();
  if (ab.byteLength > MAX_BYTES) throw new Error("Datei zu groß (Max 20 MB).");
  return { buffer: Buffer.from(ab), name: path.split("/").pop() ?? "source" };
}

export async function parseBuffer(buffer: Buffer, filename: string): Promise<ParsedFile> {
  const ext = filename.toLowerCase().split(".").pop() ?? "";
  if (ext === "csv" || ext === "tsv" || ext === "txt") {
    const text = buffer.toString("utf-8").replace(/^\uFEFF/, "");
    const res = Papa.parse<Record<string, string>>(text, {
      header: true,
      skipEmptyLines: true,
      delimiter: ext === "tsv" ? "\t" : "",
      transformHeader: (h) => h.trim(),
    });
    const rows = (res.data ?? []).filter(Boolean);
    const headers = res.meta.fields?.map((f) => f.trim()) ?? Object.keys(rows[0] ?? {});
    return { headers, rows, totalRows: rows.length };
  }
  if (ext === "xlsx" || ext === "xls") {
    const wb = new ExcelJS.Workbook();
    // exceljs accepts a Node Buffer here
    await wb.xlsx.load(buffer as unknown as ArrayBuffer);
    const ws = wb.worksheets[0];
    if (!ws) return { headers: [], rows: [], totalRows: 0 };
    const headerRow = ws.getRow(1);
    const headers: string[] = [];
    headerRow.eachCell({ includeEmpty: false }, (cell) => {
      headers.push(String(cell.value ?? "").trim());
    });
    const rows: Record<string, string>[] = [];
    for (let i = 2; i <= ws.rowCount; i++) {
      const r = ws.getRow(i);
      if (!r || r.cellCount === 0) continue;
      const out: Record<string, string> = {};
      headers.forEach((h, idx) => {
        const v = r.getCell(idx + 1).value;
        out[h] = v == null ? "" : typeof v === "object" && "text" in (v as any)
          ? String((v as any).text ?? "")
          : String(v);
      });
      // skip fully empty rows
      if (Object.values(out).some((x) => x !== "")) rows.push(out);
    }
    return { headers, rows, totalRows: rows.length };
  }
  if (ext === "json") {
    const text = buffer.toString("utf-8");
    const parsed = JSON.parse(text);
    const arr = Array.isArray(parsed) ? parsed : parsed.rows ?? [];
    const rows: Record<string, string>[] = arr.map((r: any) => {
      const out: Record<string, string> = {};
      for (const k of Object.keys(r ?? {})) out[k] = r[k] == null ? "" : String(r[k]);
      return out;
    });
    const headers = rows.length ? Object.keys(rows[0]) : [];
    return { headers, rows, totalRows: rows.length };
  }
  throw new Error(`Dateiformat nicht unterstützt: .${ext}`);
}

// ─── Transforms ───────────────────────────────────────────────────────
function normalizePhone(s: string): string {
  return s.replace(/[^0-9+]/g, "");
}

function applyTransform(value: string, t: Transform): string {
  if (!value) return value;
  switch (t) {
    case "trim":
      return value.trim();
    case "lower":
      return value.toLowerCase();
    case "upper":
      return value.toUpperCase();
    case "phone_normalize":
      return normalizePhone(value);
    case "date_parse_de": {
      const d = parseDate(value, "dd.MM.yyyy", new Date());
      return isValidDate(d) ? d.toISOString() : value;
    }
    case "date_parse_iso": {
      const d = new Date(value);
      return isNaN(d.getTime()) ? value : d.toISOString();
    }
    default:
      return value;
  }
}

function mergeValues(values: string[], strategy: string | undefined, sep = " "): string {
  const nonEmpty = values.map((v) => (v ?? "").trim()).filter(Boolean);
  if (!nonEmpty.length) return "";
  switch (strategy) {
    case "concat":
      return nonEmpty.join(sep);
    case "array_append":
      return nonEmpty.join("|");
    case "first_non_empty":
    default:
      return nonEmpty[0];
  }
}

export function resolveRow(
  row: Record<string, string>,
  mapping: Mapping,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [targetKey, def] of Object.entries(mapping.targets)) {
    const values = def.sources.map((s) => {
      let v = row[s.header] ?? "";
      for (const t of s.transforms ?? []) v = applyTransform(v, t);
      return v;
    });
    out[targetKey] = mergeValues(values, def.merge, def.separator);
  }
  return out;
}

// ─── Auto-suggest mapping by name similarity + synonym dictionary ────
function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const m: number[][] = [];
  for (let i = 0; i <= b.length; i++) m[i] = [i];
  for (let j = 0; j <= a.length; j++) m[0][j] = j;
  for (let i = 1; i <= b.length; i++) {
    for (let j = 1; j <= a.length; j++) {
      m[i][j] = b[i - 1] === a[j - 1]
        ? m[i - 1][j - 1]
        : Math.min(m[i - 1][j - 1] + 1, m[i][j - 1] + 1, m[i - 1][j] + 1);
    }
  }
  return m[b.length][a.length];
}

export function suggestMapping(headers: string[], entity: ImportEntity): Mapping {
  const fields = TARGET_FIELDS[entity];
  const targets: Mapping["targets"] = {};
  const ignored: string[] = [];
  for (const h of headers) {
    const norm = h.toLowerCase().replace(/[^a-z0-9]/g, "");
    let best: { key: string; score: number } | null = null;
    for (const f of fields) {
      const candidates = [f.key, f.label, ...(f.synonyms ?? [])].map((c) =>
        c.toLowerCase().replace(/[^a-z0-9]/g, ""),
      );
      for (const c of candidates) {
        const d = levenshtein(norm, c);
        const score = 1 - d / Math.max(norm.length, c.length, 1);
        if (!best || score > best.score) best = { key: f.key, score };
      }
    }
    if (best && best.score >= 0.7) {
      const existing = targets[best.key];
      const transforms: Transform[] = ["trim"];
      const fdef = fields.find((f) => f.key === best!.key)!;
      if (fdef.type === "email") transforms.push("lower");
      if (fdef.type === "phone") transforms.push("phone_normalize");
      if (existing) {
        existing.sources.push({ header: h, transforms });
        existing.merge ??= "first_non_empty";
      } else {
        targets[best.key] = { sources: [{ header: h, transforms }] };
      }
    } else {
      ignored.push(h);
    }
  }
  return { targets, ignored };
}

// ─── Lead writer ──────────────────────────────────────────────────────
type Action = "inserted" | "updated" | "skipped" | "error";

export async function importLeadsBatch(opts: {
  organizationId: string;
  userId: string;
  rows: { rowIndex: number; data: Record<string, string> }[];
  dedupe: Dedupe;
}): Promise<{ results: { rowIndex: number; action: Action; targetId?: string; error?: string }[] }> {
  const { organizationId, userId, rows, dedupe } = opts;
  const results: { rowIndex: number; action: Action; targetId?: string; error?: string }[] = [];

  // Resolve default pipeline + first stage for new deals
  const { data: pipeline } = await supabaseAdmin
    .from("pipelines")
    .select("id")
    .eq("organization_id", organizationId)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  let stageId: string | null = null;
  if (pipeline?.id) {
    const { data: stage } = await supabaseAdmin
      .from("pipeline_stages")
      .select("id")
      .eq("pipeline_id", pipeline.id)
      .order("position", { ascending: true })
      .limit(1)
      .maybeSingle();
    stageId = stage?.id ?? null;
  }

  for (const r of rows) {
    try {
      const d = r.data;
      const fullName = d.full_name?.trim() || [d.first_name, d.last_name].filter(Boolean).join(" ").trim();
      const email = d.email?.trim().toLowerCase() || null;
      const phone = d.phone?.trim() || null;

      if (!email && !phone && !fullName) {
        results.push({ rowIndex: r.rowIndex, action: "skipped", error: "Keine E-Mail, kein Telefon, kein Name" });
        continue;
      }

      // Match existing contact
      let existing: { id: string } | null = null;
      if (dedupe.matchKey === "email" && email) {
        const { data } = await supabaseAdmin
          .from("contacts")
          .select("id")
          .eq("organization_id", organizationId)
          .eq("email_normalized", email)
          .maybeSingle();
        existing = data ?? null;
      } else if (dedupe.matchKey === "phone" && phone) {
        const normalized = phone.replace(/[^0-9+]/g, "");
        const { data } = await supabaseAdmin
          .from("contacts")
          .select("id")
          .eq("organization_id", organizationId)
          .eq("normalized_phone", normalized)
          .maybeSingle();
        existing = data ?? null;
      }

      const contactPayload: Record<string, unknown> = {
        organization_id: organizationId,
        first_name: d.first_name || null,
        last_name: d.last_name || null,
        full_name: fullName || null,
        email,
        phone,
        city: d.city || null,
        country: d.country || null,
        age: d.age ? Number(d.age) || null : null,
        created_by: userId,
        updated_by: userId,
      };

      let contactId: string;
      let action: Action;

      if (existing) {
        if (dedupe.conflict === "skip") {
          results.push({ rowIndex: r.rowIndex, action: "skipped", targetId: existing.id });
          continue;
        }
        if (dedupe.conflict === "create_new") {
          const ins = await (supabaseAdmin.from("contacts") as any).insert(contactPayload).select("id").single();
          if (ins.error) throw new Error(ins.error.message);
          contactId = ins.data.id;
          action = "inserted";
        } else {
          const patch =
            dedupe.conflict === "update_overwrite"
              ? contactPayload
              : Object.fromEntries(Object.entries(contactPayload).filter(([, v]) => v != null));
          delete (patch as any).organization_id;
          delete (patch as any).created_by;
          const upd = await (supabaseAdmin.from("contacts") as any).update(patch).eq("id", existing.id);
          if (upd.error) throw new Error(upd.error.message);
          contactId = existing.id;
          action = "updated";
        }
      } else {
        const ins = await (supabaseAdmin.from("contacts") as any).insert(contactPayload).select("id").single();
        if (ins.error) throw new Error(ins.error.message);
        contactId = ins.data.id;
        action = "inserted";
      }

      // Create a deal if title or debt_amount provided AND we have a stage
      if (stageId && (d.title || d.debt_amount || action === "inserted")) {
        const dealPayload: Record<string, unknown> = {
          organization_id: organizationId,
          contact_id: contactId,
          stage_id: stageId,
          title: d.title || fullName || "Importierter Lead",
          debt_amount: d.debt_amount ? Number(d.debt_amount) || null : null,
          free_text: d.free_text || null,
          created_by: userId,
        };
        const dIns = await (supabaseAdmin.from("deals") as any).insert(dealPayload).select("id").single();
        if (dIns.error) throw new Error(dIns.error.message);
        results.push({ rowIndex: r.rowIndex, action, targetId: dIns.data.id });
      } else {
        results.push({ rowIndex: r.rowIndex, action, targetId: contactId });
      }
    } catch (e) {
      results.push({
        rowIndex: r.rowIndex,
        action: "error",
        error: e instanceof Error ? e.message : String(e),
      });
    }
  }
  return { results };
}

// ─── Exporters ────────────────────────────────────────────────────────
export async function exportLeadsRows(organizationId: string): Promise<{ headers: string[]; rows: string[][] }> {
  const { data, error } = await supabaseAdmin
    .from("contacts")
    .select("first_name,last_name,full_name,email,phone,city,country,age,created_at")
    .eq("organization_id", organizationId)
    .limit(50000);
  if (error) throw new Error(error.message);
  const headers = ["first_name", "last_name", "full_name", "email", "phone", "city", "country", "age", "created_at"];
  const rows = (data ?? []).map((r: any) => headers.map((h) => (r[h] == null ? "" : String(r[h]))));
  return { headers, rows };
}

export async function exportDealsRows(organizationId: string): Promise<{ headers: string[]; rows: string[][] }> {
  const { data, error } = await supabaseAdmin
    .from("deals")
    .select("id,title,debt_amount,stage_id,contact_id,created_at,won_at,lost_at")
    .eq("organization_id", organizationId)
    .limit(50000);
  if (error) throw new Error(error.message);
  const headers = ["id", "title", "debt_amount", "stage_id", "contact_id", "created_at", "won_at", "lost_at"];
  const rows = (data ?? []).map((r: any) => headers.map((h) => (r[h] == null ? "" : String(r[h]))));
  return { headers, rows };
}

export function toCsv(headers: string[], rows: string[][]): string {
  const escape = (s: string) => (/[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  const head = headers.map(escape).join(";");
  const body = rows.map((r) => r.map(escape).join(";")).join("\n");
  return "\uFEFF" + head + "\n" + body;
}

export async function toXlsx(headers: string[], rows: string[][]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Export");
  ws.addRow(headers);
  for (const r of rows) ws.addRow(r);
  const ab = await wb.xlsx.writeBuffer();
  return Buffer.from(ab as ArrayBuffer);
}
