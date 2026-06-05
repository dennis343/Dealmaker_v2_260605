// Telephony provider capability lookup.
// Single source of truth for "kann der aktuelle Anbieter Live-Audio?".
// Backed by public.telephony_integrations.capabilities (befüllt per Trigger
// aus public.telephony_provider_caps).
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export interface TelephonyCaps {
  provider: string;
  providerLabel: string;
  providerMode: "full" | "post_only";
  liveAudio: boolean;
  callRecording: boolean;
  callMetadata: boolean;
  sms: boolean;
}

const LABELS: Record<string, string> = {
  twilio: "Twilio",
  telnyx: "Telnyx",
  placetel: "Placetel",
  sipgate: "Sipgate",
  generic: "Anderer",
};

const EMPTY: TelephonyCaps = {
  provider: "none",
  providerLabel: "Kein Anbieter",
  providerMode: "post_only",
  liveAudio: false,
  callRecording: false,
  callMetadata: false,
  sms: false,
};

export async function getTelephonyCaps(orgId: string | null | undefined): Promise<TelephonyCaps> {
  if (!orgId) return EMPTY;
  const { data } = await supabase
    .from("telephony_integrations")
    .select("provider, provider_mode, capabilities, is_active")
    .eq("organization_id", orgId)
    .maybeSingle();
  if (!data || !data.is_active) return EMPTY;
  const caps = (data.capabilities ?? {}) as Record<string, boolean>;
  const provider = data.provider ?? "none";
  return {
    provider,
    providerLabel: LABELS[provider] ?? provider,
    providerMode: (data.provider_mode === "full" ? "full" : "post_only"),
    liveAudio: !!caps.live_audio,
    callRecording: !!caps.call_recording,
    callMetadata: !!caps.call_metadata,
    sms: !!caps.sms,
  };
}

export function useTelephonyCaps(orgId: string | null | undefined) {
  return useQuery({
    queryKey: ["telephony-caps", orgId ?? "none"],
    queryFn: () => getTelephonyCaps(orgId),
    enabled: !!orgId,
    staleTime: 5 * 60_000,
  });
}

export interface ProviderCapRow {
  provider: string;
  label: string;
  live_audio: boolean;
  call_recording: boolean;
  call_metadata: boolean;
  sms: boolean;
  setup_notes: string | null;
}

export function useProviderCapsCatalog() {
  return useQuery({
    queryKey: ["telephony-provider-caps-catalog"],
    queryFn: async (): Promise<ProviderCapRow[]> => {
      const { data } = await supabase
        .from("telephony_provider_caps")
        .select("provider, label, live_audio, call_recording, call_metadata, sms, setup_notes")
        .order("live_audio", { ascending: false })
        .order("label");
      return (data ?? []) as ProviderCapRow[];
    },
    staleTime: 60 * 60_000,
  });
}

// Convenience hook for components that just need the boolean.
export function useLiveAudioAvailable(orgId: string | null | undefined) {
  const { data } = useTelephonyCaps(orgId);
  const [ready, setReady] = useState(false);
  useEffect(() => { if (data !== undefined) setReady(true); }, [data]);
  return { liveAudio: data?.liveAudio ?? false, providerLabel: data?.providerLabel ?? "", ready };
}
