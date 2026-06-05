import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { listTeams, upsertTeam, deleteTeam, setTeamMember } from "@/lib/calls.functions";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Trash2, UserPlus, X } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/admin/teams")({
  component: AdminTeamsPage,
  head: () => ({ meta: [{ title: "Teams" }] }),
});

function AdminTeamsPage() {
  const fetchTeams = useServerFn(listTeams);
  const upsert = useServerFn(upsertTeam);
  const del = useServerFn(deleteTeam);
  const setMember = useServerFn(setTeamMember);
  const qc = useQueryClient();

  const [name, setName] = useState("");
  const [leadId, setLeadId] = useState<string>("");

  const { data: teamsData } = useQuery({
    queryKey: ["teams"],
    queryFn: () => fetchTeams(),
  });

  const { data: usersData } = useQuery({
    queryKey: ["org-users"],
    queryFn: async () => {
      const { data: members, error: mErr } = await supabase
        .from("organization_members")
        .select("user_id, email")
        .eq("status", "active")
        .not("user_id", "is", null);
      if (mErr) { toast.error(mErr.message); return []; }
      const ids = (members ?? []).map((m: any) => m.user_id).filter(Boolean);
      let profilesById = new Map<string, string>();
      if (ids.length) {
        const { data: profs } = await supabase
          .from("profiles")
          .select("id, full_name")
          .in("id", ids);
        profilesById = new Map((profs ?? []).map((p: any) => [p.id, p.full_name]));
      }
      return (members ?? []).map((m: any) => ({
        user_id: m.user_id,
        email: m.email,
        profiles: { full_name: profilesById.get(m.user_id) ?? null },
      }));
    },
  });

  const refresh = () => qc.invalidateQueries({ queryKey: ["teams"] });
  const userLabel = (uid: string) => {
    const u = usersData?.find((x: any) => x.user_id === uid);
    return (u as any)?.profiles?.full_name || u?.email || uid.slice(0, 8);
  };

  const candidateLeads = (usersData ?? []).filter((u: any) => !!u.user_id);

  return (
    <div className="p-6 max-w-4xl mx-auto space-y-6">
      <div>
        <h1 className="font-serif text-2xl">Teams</h1>
        <p className="text-sm text-muted-foreground">
          Teams + Teamleitung. Teamleitung kann alle Calls der Team-Mitglieder hören.
        </p>
      </div>

      <Card className="p-4 space-y-3">
        <h2 className="font-medium">Neues Team</h2>
        <div className="grid sm:grid-cols-3 gap-3">
          <Input placeholder="Team-Name" value={name} onChange={(e) => setName(e.target.value)} />
          <Select value={leadId} onValueChange={setLeadId}>
            <SelectTrigger><SelectValue placeholder={candidateLeads.length ? "Teamleitung (optional)" : "Keine aktiven Nutzer"} /></SelectTrigger>
            <SelectContent>
              {candidateLeads.map((u: any) => (
                <SelectItem key={u.user_id} value={u.user_id}>
                  {u.profiles?.full_name || u.email}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button onClick={async () => {
            if (!name.trim()) { toast.error("Bitte Team-Namen angeben"); return; }
            try {
              await upsert({ data: { name: name.trim(), leadUserId: leadId || null } });
              toast.success("Team angelegt");
              setName(""); setLeadId("");
              await qc.invalidateQueries({ queryKey: ["teams"] });
              await qc.refetchQueries({ queryKey: ["teams"] });
            } catch (e: any) {
              const msg = e instanceof Response ? await e.text().catch(() => e.statusText) : (e?.message ?? "Fehler beim Speichern");
              toast.error(msg || "Fehler beim Speichern");
              console.error("upsertTeam failed", e);
            }
          }}>Anlegen</Button>
        </div>
      </Card>

      <div className="space-y-4">
        {(teamsData?.teams ?? []).map((t: any) => {
          const members = (teamsData?.members ?? []).filter((m: any) => m.team_id === t.id);
          return (
            <Card key={t.id} className="p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <div className="font-medium">{t.name}</div>
                  <div className="text-xs text-muted-foreground">
                    Leitung: {t.lead_user_id ? userLabel(t.lead_user_id) : "—"}
                  </div>
                </div>
                <Button variant="ghost" size="sm" onClick={async () => {
                  if (!confirm(`Team "${t.name}" löschen?`)) return;
                  try { await del({ data: { id: t.id } }); refresh(); }
                  catch (e: any) { toast.error(e?.message ?? "Löschen fehlgeschlagen"); }
                }}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>

              <div className="flex flex-wrap gap-2">
                {members.map((m: any) => (
                  <span key={m.id} className="inline-flex items-center gap-1 text-xs bg-muted px-2 py-1 rounded">
                    {userLabel(m.user_id)}
                    <button onClick={async () => {
                      await setMember({ data: { teamId: t.id, userId: m.user_id, action: "remove" } });
                      refresh();
                    }}>
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
                <AddMember teamId={t.id} usersData={usersData ?? []} memberIds={members.map((m: any) => m.user_id)}
                  onAdd={async (uid) => {
                    await setMember({ data: { teamId: t.id, userId: uid, action: "add" } });
                    refresh();
                  }} />
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}

function AddMember({ teamId: _teamId, usersData, memberIds, onAdd }: { teamId: string; usersData: any[]; memberIds: string[]; onAdd: (uid: string) => Promise<void> }) {
  const [val, setVal] = useState("");
  const candidates = usersData.filter((u) => !memberIds.includes(u.user_id));
  if (!candidates.length) return null;
  return (
    <div className="inline-flex items-center gap-1">
      <Select value={val} onValueChange={setVal}>
        <SelectTrigger className="h-8 w-48"><SelectValue placeholder="Mitarbeiter…" /></SelectTrigger>
        <SelectContent>
          {candidates.map((u: any) => (
            <SelectItem key={u.user_id} value={u.user_id}>
              {u.profiles?.full_name || u.email}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Button size="sm" variant="outline" disabled={!val} onClick={async () => { if (val) { await onAdd(val); setVal(""); } }}>
        <UserPlus className="h-3 w-3" />
      </Button>
    </div>
  );
}
