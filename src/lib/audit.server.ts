import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { getRequestHeader } from "@tanstack/react-start/server";

/**
 * Phase 14: Centralized audit helper for privileged server writes.
 *
 * Every server function that mutates org-scoped privileged state
 * (system settings, API keys, webhooks, SMTP, email templates,
 * automations, telephony credentials, role/permission assignments,
 * user lifecycle, etc.) MUST call `auditLog()` after the write.
 *
 * Failures are swallowed: a missing audit entry must never block the
 * primary action, but the original error path remains intact.
 */
export interface AuditLogInput {
  organizationId: string;
  actorUserId: string | null;
  action: string; // e.g. "api_key.create", "smtp.update", "user.invite"
  entityType: string; // e.g. "api_key", "org_smtp_settings"
  entityId?: string | null;
  oldValues?: Record<string, unknown> | null;
  newValues?: Record<string, unknown> | null;
}

const REDACT_KEYS = [
  "password",
  "secret",
  "token",
  "api_key",
  "apikey",
  "client_secret",
  "service_role",
  "access_token",
  "refresh_token",
  "signing_key",
  "encrypted",
];

function redact(value: unknown): unknown {
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) return value.map(redact);
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      const lower = k.toLowerCase();
      if (REDACT_KEYS.some((needle) => lower.includes(needle))) {
        out[k] = v == null ? null : "[REDACTED]";
      } else {
        out[k] = redact(v);
      }
    }
    return out;
  }
  return value;
}

export async function auditLog(input: AuditLogInput): Promise<void> {
  try {
    let ip: string | null = null;
    let userAgent: string | null = null;
    try {
      const fwd = getRequestHeader("x-forwarded-for");
      if (fwd) ip = fwd.split(",")[0]?.trim() ?? null;
      userAgent = getRequestHeader("user-agent") ?? null;
    } catch {
      // getRequestHeader only works inside a request context
    }

    await supabaseAdmin.from("audit_logs").insert({
      organization_id: input.organizationId,
      actor_user_id: input.actorUserId,
      action: input.action,
      entity_type: input.entityType,
      entity_id: input.entityId ?? null,
      old_values: input.oldValues ? (redact(input.oldValues) as any) : null,
      new_values: input.newValues ? (redact(input.newValues) as any) : null,
      ip_address: ip,
      user_agent: userAgent,
    });
  } catch (err) {
    // Never block the originating action because audit logging failed.
    console.error("[audit] failed to write audit_logs entry", err);
  }
}
