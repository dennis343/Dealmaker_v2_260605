import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";

interface Props {
  caseId: string;
  organizationId: string;
  currentOwnerId?: string | null;
}

export function OwnerSelect({ caseId, organizationId, currentOwnerId }: Props) {
  const qc = useQueryClient();

  const { data: members } = useQuery({
    queryKey: ["org-members-min", organizationId],
    enabled: !!organizationId,
    queryFn: async () => {
      // organization_members.user_id has FK to auth.users (not profiles), so
      // PostgREST cannot infer the join. Fetch members + profiles separately.
      const { data: rows, error } = await supabase
        .from("organization_members")
        .select("user_id")
        .eq("organization_id", organizationId)
        .eq("status", "active")
        .not("user_id", "is", null);
      if (error) throw error;
      const ids = (rows ?? []).map((r: any) => r.user_id).filter(Boolean);
      if (!ids.length) return [] as Array<{ user_id: string; full_name: string | null; email: string | null }>;
      const { data: profiles, error: pErr } = await supabase
        .from("profiles")
        .select("id, full_name, email")
        .in("id", ids);
      if (pErr) throw pErr;
      return (profiles ?? []).map((p: any) => ({ user_id: p.id, full_name: p.full_name, email: p.email }));
    },
  });

  const update = useMutation({
    mutationFn: async (val: string) => {
      const owner_id = val === "none" ? null : val;
      const { error } = await supabase
        .from("deals")
        .update({ owner_id })
        .eq("id", caseId);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Hauptansprechpartner aktualisiert");
      qc.invalidateQueries({ queryKey: ["lead", caseId] });
      qc.invalidateQueries({ queryKey: ["leads"] });
      qc.invalidateQueries({ queryKey: ["pipeline"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Konnte nicht aktualisieren"),
  });

  return (
    <Select
      value={currentOwnerId ?? "none"}
      onValueChange={(v) => update.mutate(v)}
      disabled={update.isPending}
    >
      <SelectTrigger className="h-8 w-[220px] text-sm">
        <SelectValue placeholder="Niemand zugewiesen" />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="none">— Niemand —</SelectItem>
        {members?.map((m) => (
          <SelectItem key={m.user_id} value={m.user_id}>
            {m.full_name || m.email || m.user_id.slice(0, 8)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
