// Mini-UI: Skript-Freigaben pro Rolle/User verwalten (Admin only).
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ShieldCheck, X, Plus, Globe } from "lucide-react";
import { toast } from "sonner";
import { useState } from "react";

type Assignment = { id: string; script_id: string; role_id: string | null; user_id: string | null };
type Role = { id: string; name: string };
type Member = { user_id: string | null; email: string };

export function ScriptAssignmentsSection({
  scriptId, organizationId, currentUserId, canEdit,
}: { scriptId: string; organizationId: string; currentUserId: string; canEdit: boolean }) {
  const qc = useQueryClient();
  const [pickType, setPickType] = useState<"role" | "user">("role");
  const [pickValue, setPickValue] = useState<string>("");

  const { data: assignments } = useQuery({
    queryKey: ["script-assignments", scriptId],
    queryFn: async () => {
      const { data } = await supabase.from("call_script_assignments" as any)
        .select("id, script_id, role_id, user_id")
        .eq("script_id", scriptId);
      return ((data ?? []) as unknown as Assignment[]);
    },
  });

  const { data: roles } = useQuery({
    queryKey: ["org-roles", organizationId],
    queryFn: async () => {
      const { data } = await supabase.from("roles").select("id, name").eq("organization_id", organizationId).order("name");
      return ((data ?? []) as Role[]);
    },
  });

  const { data: members } = useQuery({
    queryKey: ["org-members-list", organizationId],
    queryFn: async () => {
      const { data } = await supabase.from("organization_members")
        .select("user_id, email").eq("organization_id", organizationId).eq("status", "active").order("email");
      return ((data ?? []) as Member[]).filter((m) => m.user_id);
    },
  });

  const add = useMutation({
    mutationFn: async () => {
      if (!pickValue) throw new Error("Bitte Rolle oder Person wählen");
      const payload: any = {
        organization_id: organizationId,
        script_id: scriptId,
        created_by: currentUserId,
      };
      if (pickType === "role") payload.role_id = pickValue;
      else payload.user_id = pickValue;
      const { error } = await supabase.from("call_script_assignments" as any).insert(payload);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Freigabe ergänzt");
      setPickValue("");
      qc.invalidateQueries({ queryKey: ["script-assignments", scriptId] });
    },
    onError: (e: any) => toast.error(e.message),
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("call_script_assignments" as any).delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["script-assignments", scriptId] }),
    onError: (e: any) => toast.error(e.message),
  });

  const list = assignments ?? [];
  const roleName = (id: string) => roles?.find((r) => r.id === id)?.name ?? id.slice(0, 6);
  const userEmail = (id: string) => members?.find((m) => m.user_id === id)?.email ?? id.slice(0, 6);

  return (
    <Card className="p-4 space-y-3">
      <div className="flex items-center gap-2">
        <ShieldCheck className="h-4 w-4" />
        <h3 className="text-sm font-medium">Freigabe</h3>
        <span className="text-xs text-muted-foreground">
          {list.length === 0 ? "Für alle Mitglieder sichtbar" : `${list.length} Zuweisung${list.length === 1 ? "" : "en"}`}
        </span>
      </div>

      {list.length === 0 ? (
        <p className="text-xs text-muted-foreground flex items-center gap-1.5">
          <Globe className="h-3.5 w-3.5" />
          Solange keine Rolle oder Person eingetragen ist, dürfen alle Mitglieder dieses Skript nutzen.
        </p>
      ) : (
        <ul className="flex flex-wrap gap-1.5">
          {list.map((a) => (
            <li key={a.id}>
              <Badge variant="secondary" className="gap-1.5 pr-1">
                <span>{a.role_id ? `Rolle: ${roleName(a.role_id)}` : `Nutzer: ${userEmail(a.user_id!)}`}</span>
                {canEdit && (
                  <button type="button" onClick={() => remove.mutate(a.id)} className="hover:text-destructive">
                    <X className="h-3 w-3" />
                  </button>
                )}
              </Badge>
            </li>
          ))}
        </ul>
      )}

      {canEdit && (
        <div className="flex gap-2 flex-wrap items-end pt-2 border-t">
          <Select value={pickType} onValueChange={(v) => { setPickType(v as any); setPickValue(""); }}>
            <SelectTrigger className="h-8 w-[110px] text-xs"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="role" className="text-xs">Rolle</SelectItem>
              <SelectItem value="user" className="text-xs">Person</SelectItem>
            </SelectContent>
          </Select>
          <Select value={pickValue} onValueChange={setPickValue}>
            <SelectTrigger className="h-8 w-[220px] text-xs"><SelectValue placeholder={pickType === "role" ? "Rolle wählen …" : "Person wählen …"} /></SelectTrigger>
            <SelectContent>
              {pickType === "role"
                ? (roles ?? []).map((r) => <SelectItem key={r.id} value={r.id} className="text-xs">{r.name}</SelectItem>)
                : (members ?? []).map((m) => <SelectItem key={m.user_id!} value={m.user_id!} className="text-xs">{m.email}</SelectItem>)
              }
            </SelectContent>
          </Select>
          <Button size="sm" onClick={() => add.mutate()} disabled={!pickValue || add.isPending}>
            <Plus className="h-3.5 w-3.5 mr-1" />Freigeben
          </Button>
        </div>
      )}
    </Card>
  );
}
