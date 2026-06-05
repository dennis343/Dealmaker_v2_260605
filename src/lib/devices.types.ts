export type PairedDevice = {
  id: string;
  user_id: string;
  device_name: string | null;
  device_label: string | null;
  platform: string | null;
  device_identifier: string | null;
  push_token?: string | null;
  notification_permission_status: string | null;
  status: "active" | "inactive" | "revoked";
  last_seen_at: string | null;
  paired_at: string;
  created_at: string;
  user_email?: string | null;
};