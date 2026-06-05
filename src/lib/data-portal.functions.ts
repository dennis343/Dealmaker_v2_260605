// Data Portal server functions — Import/Export for the Admin Hub.
// All ops require active membership + manage_system_settings on the target org.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { Mapping, Dedupe, ImportEntity, TARGET_FIELDS } from "@/lib/data-portal/schema";

const ADMIN_PERM = "manage_system_settings";

// 1) Create job + return signed upload URL.
export const createImportJob = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: any) =>
    z
      .object({
        organizationId: z.string().uuid(),
        entity: ImportEntity,
        filename: z.string().min(1).max(255),
      })
      .parse(i),
  )
  .handler(async ({ context, data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { assertOrgPermission } = await import("@/lib/org-context.server");
    await assertOrgPermission(context.userId, data.organizationId, ADMIN_PERM);

    const ext = data.filename.toLowerCase().split(".").pop() ?? "csv";
    if (!["csv", "tsv", "txt", "xlsx", "xls", "json"].includes(ext)) {
      throw new Error(`Dateiformat .${ext} wird nicht unterstützt`);
    }

    const ins = await (supabaseAdmin.from("import_jobs") as any)
      .insert({
        organization_id: data.organizationId,
        entity: data.entity,
        status: "draft",
        source_filename: data.filename,
        created_by: context.userId,
      })
      .select("id")
      .single();
    if (ins.error) throw new Error(ins.error.message);
    const jobId = ins.data.id as string;
    const path = `${data.organizationId}/${jobId}/source.${ext}`;

    const { data: signed, error: sErr } = await supabaseAdmin.storage
      .from("imports")
      .createSignedUploadUrl(path);
    if (sErr || !signed) throw new Error(`Upload-URL fehlgeschlagen: ${sErr?.message}`);

    await (supabaseAdmin.from("import_jobs") as any)
      .update({ source_storage_path: path, status: "draft" })
      .eq("id", jobId);

    return { jobId, path, token: signed.token, signedUrl: signed.signedUrl };
  });

// 2) Parse uploaded file -> headers + preview rows; auto-suggest mapping.
export const parseImportPreview = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: any) =>
    z.object({ organizationId: z.string().uuid(), jobId: z.string().uuid() }).parse(i),
  )
  .handler(async ({ context, data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { assertOrgPermission } = await import("@/lib/org-context.server");
    const engine = await import("@/lib/data-portal/engine.server");
    await assertOrgPermission(context.userId, data.organizationId, ADMIN_PERM);

    const { data: job, error } = await supabaseAdmin
      .from("import_jobs")
      .select("*")
      .eq("id", data.jobId)
      .eq("organization_id", data.organizationId)
      .single();
    if (error || !job?.source_storage_path) throw new Error("Import-Job nicht gefunden");

    const { buffer, name } = await engine.downloadSourceFile(job.source_storage_path);
    const parsed = await engine.parseBuffer(buffer, name);
    const preview = parsed.rows.slice(0, 50);
    const suggested = engine.suggestMapping(parsed.headers, job.entity as ImportEntity);

    await (supabaseAdmin.from("import_jobs") as any)
      .update({
        status: "uploaded",
        headers: parsed.headers,
        preview,
        total_rows: parsed.totalRows,
        mapping: suggested,
      })
      .eq("id", data.jobId);

    return {
      headers: parsed.headers,
      preview,
      totalRows: parsed.totalRows,
      suggestedMapping: suggested,
      targetFields: TARGET_FIELDS[job.entity as ImportEntity],
    };
  });

// 3) Save mapping + dedupe config.
export const saveImportMapping = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: any) =>
    z
      .object({
        organizationId: z.string().uuid(),
        jobId: z.string().uuid(),
        mapping: Mapping,
        dedupe: Dedupe,
      })
      .parse(i),
  )
  .handler(async ({ context, data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { assertOrgPermission } = await import("@/lib/org-context.server");
    await assertOrgPermission(context.userId, data.organizationId, ADMIN_PERM);
    const { error } = await (supabaseAdmin.from("import_jobs") as any)
      .update({ mapping: data.mapping, dedupe: data.dedupe, status: "mapped" })
      .eq("id", data.jobId)
      .eq("organization_id", data.organizationId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

// 4) Propose a new custom field (logged only, admin confirms in /admin/fields).
export const proposeCustomField = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: any) =>
    z
      .object({
        organizationId: z.string().uuid(),
        entity: ImportEntity,
        header: z.string().min(1).max(255),
        samples: z.array(z.string()).max(20).default([]),
      })
      .parse(i),
  )
  .handler(async ({ context, data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { assertOrgPermission } = await import("@/lib/org-context.server");
    await assertOrgPermission(context.userId, data.organizationId, ADMIN_PERM);
    const key = data.header
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/(^_|_$)/g, "")
      .slice(0, 60);
    const { error } = await (supabaseAdmin.from("import_field_suggestions") as any).insert({
      organization_id: data.organizationId,
      entity: data.entity,
      source_header: data.header,
      suggested_key: key,
      suggested_label: data.header,
      sample_values: data.samples,
      created_by: context.userId,
    });
    if (error) throw new Error(error.message);
    return { ok: true, suggestedKey: key };
  });

// 5) Validate + dry-run.
export const validateImportPreview = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: any) =>
    z.object({ organizationId: z.string().uuid(), jobId: z.string().uuid() }).parse(i),
  )
  .handler(async ({ context, data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { assertOrgPermission } = await import("@/lib/org-context.server");
    const engine = await import("@/lib/data-portal/engine.server");
    await assertOrgPermission(context.userId, data.organizationId, ADMIN_PERM);
    const { data: job } = await supabaseAdmin
      .from("import_jobs")
      .select("*")
      .eq("id", data.jobId)
      .eq("organization_id", data.organizationId)
      .single();
    if (!job) throw new Error("Job nicht gefunden");
    const mapping = job.mapping as unknown as Mapping;
    const preview = (job.preview as Record<string, string>[]) ?? [];
    const resolved = preview.map((r, idx) => ({ rowIndex: idx, resolved: engine.resolveRow(r, mapping) }));
    const issues: { rowIndex: number; error: string }[] = [];
    for (const r of resolved) {
      if (job.entity === "leads") {
        const { email, phone, full_name, first_name, last_name } = r.resolved;
        if (!email && !phone && !full_name && !first_name && !last_name) {
          issues.push({ rowIndex: r.rowIndex, error: "Keine E-Mail, kein Telefon, kein Name" });
        }
      }
    }
    await (supabaseAdmin.from("import_jobs") as any)
      .update({ status: "validated", error_summary: { previewIssues: issues.length } })
      .eq("id", data.jobId);
    return { resolved, issues };
  });

// 6) Run import (Leads only for now). Processes ALL rows in chunks within a single call.
export const runImportJob = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: any) =>
    z.object({ organizationId: z.string().uuid(), jobId: z.string().uuid() }).parse(i),
  )
  .handler(async ({ context, data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { assertOrgPermission } = await import("@/lib/org-context.server");
    const engine = await import("@/lib/data-portal/engine.server");
    await assertOrgPermission(context.userId, data.organizationId, ADMIN_PERM);

    const { data: job } = await supabaseAdmin
      .from("import_jobs")
      .select("*")
      .eq("id", data.jobId)
      .eq("organization_id", data.organizationId)
      .single();
    if (!job || !job.source_storage_path) throw new Error("Job nicht gefunden");
    if (job.entity !== "leads") {
      throw new Error("Aktuell ist nur der Lead-Import unterstützt. Weitere Entitäten folgen.");
    }

    await (supabaseAdmin.from("import_jobs") as any)
      .update({ status: "running", processed_rows: 0, inserted_rows: 0, updated_rows: 0, skipped_rows: 0, error_rows: 0 })
      .eq("id", data.jobId);

    const { buffer, name } = await engine.downloadSourceFile(job.source_storage_path);
    const parsed = await engine.parseBuffer(buffer, name);
    const mapping = job.mapping as unknown as Mapping;
    const dedupe = (job.dedupe as unknown as Dedupe) ?? { matchKey: "email", conflict: "update_fill" };

    let inserted = 0, updated = 0, skipped = 0, errored = 0;
    const CHUNK = 100;
    for (let i = 0; i < parsed.rows.length; i += CHUNK) {
      const slice = parsed.rows.slice(i, i + CHUNK).map((row, k) => ({
        rowIndex: i + k,
        data: engine.resolveRow(row, mapping),
      }));
      const { results } = await engine.importLeadsBatch({
        organizationId: data.organizationId,
        userId: context.userId,
        rows: slice,
        dedupe,
      });
      // Persist row results
      const rowsToInsert = results.map((r, idx) => ({
        job_id: data.jobId,
        organization_id: data.organizationId,
        row_index: r.rowIndex,
        source_row: parsed.rows[r.rowIndex] ?? {},
        resolved_row: slice[idx]?.data ?? {},
        target_id: r.targetId ?? null,
        action: r.action,
        error: r.error ?? null,
      }));
      await (supabaseAdmin.from("import_job_rows") as any).insert(rowsToInsert);
      for (const r of results) {
        if (r.action === "inserted") inserted++;
        else if (r.action === "updated") updated++;
        else if (r.action === "skipped") skipped++;
        else if (r.action === "error") errored++;
      }
      await (supabaseAdmin.from("import_jobs") as any)
        .update({
          processed_rows: i + slice.length,
          inserted_rows: inserted,
          updated_rows: updated,
          skipped_rows: skipped,
          error_rows: errored,
        })
        .eq("id", data.jobId);
    }
    await (supabaseAdmin.from("import_jobs") as any)
      .update({ status: "completed", completed_at: new Date().toISOString() })
      .eq("id", data.jobId);
    return { inserted, updated, skipped, errored, total: parsed.rows.length };
  });

// 7) Rollback (delete rows inserted by job; cannot restore overwritten fields)
export const rollbackImportJob = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: any) =>
    z.object({ organizationId: z.string().uuid(), jobId: z.string().uuid() }).parse(i),
  )
  .handler(async ({ context, data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { assertOrgPermission } = await import("@/lib/org-context.server");
    await assertOrgPermission(context.userId, data.organizationId, ADMIN_PERM);
    const { data: rows } = await supabaseAdmin
      .from("import_job_rows")
      .select("target_id, action")
      .eq("job_id", data.jobId)
      .eq("organization_id", data.organizationId)
      .eq("action", "inserted");
    const ids = (rows ?? []).map((r: any) => r.target_id).filter(Boolean);
    if (ids.length) {
      // Delete deals first (FK), then contacts. Caller ist Lead-Import.
      await (supabaseAdmin.from("deals") as any).delete().in("id", ids).eq("organization_id", data.organizationId);
      await (supabaseAdmin.from("contacts") as any).delete().in("id", ids).eq("organization_id", data.organizationId);
    }
    await (supabaseAdmin.from("import_jobs") as any)
      .update({ status: "rolled_back", rolled_back_at: new Date().toISOString() })
      .eq("id", data.jobId);
    return { rolledBack: ids.length };
  });

// 8) List jobs + get one
export const listImportJobs = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: any) => z.object({ organizationId: z.string().uuid() }).parse(i))
  .handler(async ({ context, data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { assertOrgPermission } = await import("@/lib/org-context.server");
    await assertOrgPermission(context.userId, data.organizationId, ADMIN_PERM);
    const { data: jobs, error } = await supabaseAdmin
      .from("import_jobs")
      .select("id, entity, status, source_filename, total_rows, inserted_rows, updated_rows, skipped_rows, error_rows, created_at, completed_at")
      .eq("organization_id", data.organizationId)
      .order("created_at", { ascending: false })
      .limit(50);
    if (error) throw new Error(error.message);
    return jobs ?? [];
  });

export const getImportJob = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: any) =>
    z.object({ organizationId: z.string().uuid(), jobId: z.string().uuid() }).parse(i),
  )
  .handler(async ({ context, data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { assertOrgPermission } = await import("@/lib/org-context.server");
    await assertOrgPermission(context.userId, data.organizationId, ADMIN_PERM);
    const { data: job, error } = await supabaseAdmin
      .from("import_jobs")
      .select("*")
      .eq("id", data.jobId)
      .eq("organization_id", data.organizationId)
      .single();
    if (error) throw new Error(error.message);
    return job;
  });

// 9) Field suggestions
export const listFieldSuggestions = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: any) => z.object({ organizationId: z.string().uuid() }).parse(i))
  .handler(async ({ context, data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { assertOrgPermission } = await import("@/lib/org-context.server");
    await assertOrgPermission(context.userId, data.organizationId, ADMIN_PERM);
    const { data: rows, error } = await supabaseAdmin
      .from("import_field_suggestions")
      .select("*")
      .eq("organization_id", data.organizationId)
      .eq("status", "open")
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) throw new Error(error.message);
    return rows ?? [];
  });

// 10) Export (returns base64-encoded payload)
export const exportEntity = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: any) =>
    z
      .object({
        organizationId: z.string().uuid(),
        entity: ImportEntity,
        format: z.enum(["csv", "xlsx"]),
      })
      .parse(i),
  )
  .handler(async ({ context, data }) => {
    const { assertOrgPermission } = await import("@/lib/org-context.server");
    const engine = await import("@/lib/data-portal/engine.server");
    await assertOrgPermission(context.userId, data.organizationId, ADMIN_PERM);
    let payload: { headers: string[]; rows: string[][] };
    if (data.entity === "leads") payload = await engine.exportLeadsRows(data.organizationId);
    else if (data.entity === "deals") payload = await engine.exportDealsRows(data.organizationId);
    else throw new Error(`Export für ${data.entity} folgt in einer späteren Version`);
    if (data.format === "csv") {
      const csv = engine.toCsv(payload.headers, payload.rows);
      return {
        filename: `${data.entity}-${new Date().toISOString().slice(0, 10)}.csv`,
        mime: "text/csv;charset=utf-8",
        base64: Buffer.from(csv, "utf-8").toString("base64"),
        rows: payload.rows.length,
      };
    }
    const buf = await engine.toXlsx(payload.headers, payload.rows);
    return {
      filename: `${data.entity}-${new Date().toISOString().slice(0, 10)}.xlsx`,
      mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      base64: buf.toString("base64"),
      rows: payload.rows.length,
    };
  });
