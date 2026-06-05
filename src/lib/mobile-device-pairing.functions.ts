import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database } from "@/integrations/supabase/types";

function createPublicServerClient() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error("Server configuration missing for device pairing.");
  }
  return createClient<Database>(url, key, {
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
  });
}

function friendlyPairingError(error: any) {
  const message = String(error?.message ?? error ?? "");
  if (message.includes("pairing_expired")) return "Dieser Kopplungscode ist abgelaufen.";
  if (message.includes("pairing_already_completed"))
    return "Dieser Kopplungscode wurde bereits verwendet.";
  if (message.includes("invalid_pairing_token") || message.includes("missing_pairing_token"))
    return "Dieser Kopplungscode ist ungültig.";
  if (message.includes("device_limit_reached"))
    return "Für diesen Nutzer sind bereits zu viele aktive Geräte gekoppelt.";
  return message || "Dieses Gerät konnte nicht gekoppelt werden.";
}

export const completeDevicePairingPublic = createServerFn({ method: "POST" })
  .inputValidator(
    (d: {
      token: string;
      deviceName: string;
      platform?: string;
      deviceIdentifier?: string;
      pushToken?: string;
      notificationPermissionStatus?: string;
      userAgent?: string;
    }) =>
      z
        .object({
          token: z.string().min(8).max(300),
          deviceName: z.string().min(1).max(100),
          platform: z.string().max(40).optional(),
          deviceIdentifier: z.string().max(200).optional(),
          pushToken: z.string().max(500).optional(),
          notificationPermissionStatus: z.string().max(40).optional(),
          userAgent: z.string().max(400).optional(),
        })
        .parse(d),
  )
  .handler(async ({ data }) => {
    const supabase = createPublicServerClient();
    const { data: result, error } = await (supabase as any).rpc("complete_device_pairing", {
      _pairing_token: data.token,
      _device_name: data.deviceName,
      _platform: data.platform ?? null,
      _device_identifier: data.deviceIdentifier ?? data.userAgent ?? null,
      _push_token: data.pushToken ?? null,
      _notification_permission_status: data.notificationPermissionStatus ?? null,
      _user_agent: data.userAgent ?? null,
    });
    if (error) {
      console.error("complete-device-pairing failed:", error);
      throw new Response(friendlyPairingError(error), { status: 400 });
    }
    return result as { success: boolean; device_id: string; status: string };
  });
