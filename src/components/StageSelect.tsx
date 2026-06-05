import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";

export function StageSelect({ caseId, organizationId, currentStageId }: { caseId: string; organizationId: string; currentStageId: string | null }) {
  const qc = useQueryClient();
  const { data: stages } = useQuery({
    queryKey: ["pipeline-stages", organizationId],
    queryFn: async () => (await supabase.from("pipeline_stages").select("id,name,color").eq("organization_id", organizationId).order("position")).data ?? [],
  });
  const m = useMutation({
    mutationFn: async (stage_id: string) => {
      const { error } = await supabase.from("deals").update({ stage_id }).eq("id", caseId);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Phase aktualisiert"); qc.invalidateQueries({ queryKey: ["lead", caseId] }); qc.invalidateQueries({ queryKey: ["pipeline"] }); },
    onError: (e: any) => toast.error(e?.message ?? "Fehler"),
  });
  return (
    <Select value={currentStageId ?? undefined} onValueChange={(v) => m.mutate(v)}>
      <SelectTrigger className="h-7 text-xs w-auto min-w-[160px]"><SelectValue placeholder="Phase wählen" /></SelectTrigger>
      <SelectContent>
        {stages?.map((s: any) => (
          <SelectItem key={s.id} value={s.id}>
            <span className="inline-flex items-center gap-2"><span className="h-2 w-2 rounded-full" style={{ background: s.color }} />{s.name}</span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
