import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assertOrgPermission } from "@/lib/org-context.server";
import type { PairedDevice } from "@/lib/devices.types";
import { createDevicePairingSession, throwDeviceRpcError } from "@/lib/devices.server";

export const listDevices = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { userId?: string; all?: boolean }) =>
    z.object({ userId: z.string().uuid().optional(), all: z.boolean().optional() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const client = (context as any).supabase;
    const callerId = (context as any).userId as string;

    // M-5: Fremde User-Devices oder Org-weite Listen erfordern manage_users.
    // Default-Pfad (eigene Devices) bleibt offen.
    if ((data.userId && data.userId !== callerId) || data.all) {
      const { data: m } = await client
        .from("organization_members")
        .select("organization_id")
        .eq("user_id", callerId)
        .eq("status", "active")
        .maybeSingle();
      if (!m?.organization_id) throw new Response("forbidden", { status: 403 });
      await assertOrgPermission(callerId, m.organization_id, "manage_users");
    }

    let query = client
      .from("paired_devices")
      .select(
        "id, user_id, device_name, device_label, platform, device_identifier, notification_permission_status, status, last_seen_at, paired_at, created_at",
      )
      .neq("status", "revoked")
      .order("paired_at", { ascending: false });

    if (data.userId) query = query.eq("user_id", data.userId);
    else if (!data.all) query = query.eq("user_id", callerId);

    const { data: rows, error } = await query;
    if (error) throw new Response(error.message, { status: 500 });
    const userIds = [...new Set((rows ?? []).map((row: any) => row.user_id).filter(Boolean))];
    const emailByUser = new Map<string, string>();
    if (userIds.length > 0) {
      const { data: members } = await client
        .from("organization_members")
        .select("user_id, email")
        .in("user_id", userIds);
      for (const member of members ?? []) emailByUser.set(member.user_id, member.email);
    }
    return {
      success: true,
      devices: (rows ?? []).map((row: any) => ({
        ...row,
        user_email: emailByUser.get(row.user_id) ?? null,
      })) as PairedDevice[],
    };
  });

export const createPairingToken = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { userId?: string; deviceNameHint?: string }) =>
    z
      .object({
        userId: z.string().uuid().optional(),
        deviceNameHint: z.string().max(100).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    return createDevicePairingSession({
      actorId: (context as any).userId as string,
      targetId: data.userId,
      deviceNameHint: data.deviceNameHint,
    });
  });

export const getPairingStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { sessionId: string }) => z.object({ sessionId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const client = (context as any).supabase;
    const { data: status, error } = await (client as any).rpc("get_device_pairing_session_status", {
      _session_id: data.sessionId,
    });
    if (error) return throwDeviceRpcError("get-device-pairing-session-status", error);
    return status as {
      success: boolean;
      status: "pending" | "completed" | "expired" | "cancelled" | "failed";
      expires_at: string;
      completed_at: string | null;
      completed_device_id: string | null;
    };
  });

export const revokeDevice = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { deviceId: string; action?: "activate" | "deactivate" | "remove" }) =>
    z
      .object({
        deviceId: z.string().uuid(),
        action: z.enum(["activate", "deactivate", "remove"]).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const client = (context as any).supabase;
    const { data: result, error } = await (client as any).rpc("revoke_paired_device", {
      _device_id: data.deviceId,
      _action: data.action ?? "deactivate",
    });
    if (error) return throwDeviceRpcError("revoke-paired-device", error);
    return result as { success: boolean; device_id: string; status: string };
  });

export const redeemPairingToken = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (d: {
      token: string;
      deviceName: string;
      platform?: string;
      userAgent?: string;
      phoneNumber?: string;
    }) =>
      z
        .object({
          token: z.string().min(8).max(300),
          deviceName: z.string().min(1).max(100),
          platform: z.string().max(40).optional(),
          userAgent: z.string().max(400).optional(),
          phoneNumber: z.string().max(40).optional(),
        })
        .parse(d),
  )
  .handler(async ({ data, context }) => {
    const client = (context as any).supabase;
    const { data: redeemed, error } = await (client as any).rpc("complete_device_pairing", {
      _pairing_token: data.token,
      _device_name: data.deviceName,
      _platform: data.platform ?? null,
      _device_identifier: data.userAgent ?? null,
      _push_token: null,
      _notification_permission_status: null,
      _user_agent: data.userAgent ?? null,
    });
    if (error) return throwDeviceRpcError("complete-device-pairing", error);
    return redeemed as { success: boolean; device_id: string; status: string };
  });

export const pingDevice = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { deviceId: string }) => z.object({ deviceId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const client = (context as any).supabase;
    const { error } = await client
      .from("paired_devices")
      .update({ last_seen_at: new Date().toISOString() })
      .eq("id", data.deviceId)
      .eq("user_id", context.userId);
    if (error) throw new Response(error.message, { status: 500 });
    return { success: true };
  });
