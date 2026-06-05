import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { CheckCircle2, Pencil, Check } from "lucide-react";
import { NewTaskDialog } from "@/components/NewTaskDialog";
import { EditTaskDialog } from "@/components/EditTaskDialog";
import { ModuleExplainer } from "@/components/ModuleExplainer";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/tasks")({ component: Tasks });

const STATUS_META: Record<string, { label: string; className: string }> = {
  open: { label: "Offen", className: "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30" },
  in_progress: { label: "In Arbeit", className: "bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/30" },
  done: { label: "Erledigt", className: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30" },
  cancelled: { label: "Abgebrochen", className: "bg-muted text-muted-foreground border-border" },
};

function Tasks() {
  const qc = useQueryClient();
  const { user, membership } = useAuth();
  const orgId = membership?.organization_id;
  const [editing, setEditing] = useState<any | null>(null);
  const [mineOnly, setMineOnly] = useState(true);
  const [hideDone, setHideDone] = useState(true);

  const { data: members } = useQuery({
    queryKey: ["org-members-min", orgId],
    enabled: !!orgId,
    queryFn: async () => {
      const { data: mems, error } = await supabase
        .from("organization_members")
        .select("user_id")
        .eq("organization_id", orgId!)
        .eq("status", "active")
        .not("user_id", "is", null);
      if (error) throw error;
      const ids = (mems ?? []).map((m: any) => m.user_id).filter(Boolean);
      if (!ids.length) return [] as Array<{ id: string; full_name: string | null; email: string | null }>;
      const { data: profs, error: pe } = await supabase
        .from("profiles")
        .select("id, full_name, email")
        .in("id", ids);
      if (pe) throw pe;
      return profs ?? [];
    },
  });

  const memberById = useMemo(() => {
    const m = new Map<string, { full_name: string | null; email: string | null }>();
    for (const p of members ?? []) m.set(p.id, p);
    return m;
  }, [members]);

  function initials(name?: string | null, email?: string | null): string {
    const src = (name || email || "?").trim();
    const parts = src.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
    return src.slice(0, 2).toUpperCase();
  }

  const { data, isLoading } = useQuery({
    queryKey: ["tasks"],
    queryFn: async () => {
      const { data, error } = await supabase.from("tasks")
        .select("*, deals(title)").order("due_at", { ascending: true }).limit(300);
      if (error) throw error;
      return data;
    },
  });

  const filtered = useMemo(() => {
    let rows = (data ?? []) as any[];
    // „Nur meine Aufgaben" = ausschließlich Aufgaben, bei denen ich aktuell als Zuständig eingetragen bin.
    // Beim Wechsel der Zuständigkeit verschwindet die Aufgabe damit sofort aus meiner Liste.
    if (mineOnly && user?.id) rows = rows.filter((t) => t.assigned_to === user.id);
    if (hideDone) rows = rows.filter((t) => t.status !== "done");
    return rows;
  }, [data, mineOnly, hideDone, user?.id]);

  const done = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("tasks").update({ status: "done", completed_at: new Date().toISOString() }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Aufgabe erledigt"); qc.invalidateQueries({ queryKey: ["tasks"] }); },
  });

  const changeStatus = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: string }) => {
      const patch: any = { status };
      if (status === "done") patch.completed_at = new Date().toISOString();
      else patch.completed_at = null;
      const { error } = await supabase.from("tasks").update(patch).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Status aktualisiert"); qc.invalidateQueries({ queryKey: ["tasks"] }); },
    onError: (e: any) => toast.error(e?.message ?? "Konnte Status nicht ändern"),
  });

  const changeAssignee = useMutation({
    mutationFn: async ({ id, userId }: { id: string; userId: string | null }) => {
      const { error } = await supabase.from("tasks").update({ assigned_to: userId } as any).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Zuständig geändert"); qc.invalidateQueries({ queryKey: ["tasks"] }); },
    onError: (e: any) => toast.error(e?.message ?? "Konnte Zuordnung nicht ändern"),
  });

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-4 max-w-5xl">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <h1 className="font-serif text-2xl sm:text-3xl">Aufgaben</h1>
        <div className="flex"><NewTaskDialog /></div>
      </div>
      <ModuleExplainer
        intro="Aufgaben sind dein To-do für jeden Lead — Rückrufe, Wiedervorlagen, Recherchen, interne Schritte. Sie sind direkt mit einem Lead verknüpft, haben Fälligkeit und Status. So vergisst niemand mehr eine Zusage oder einen Follow-up-Termin."
        benefits={[
          "Klare Verantwortlichkeit: jede Aufgabe gehört zu einem Lead und einer Person",
          "Fälligkeitsdatum + Status verhindern, dass Leads im Sand verlaufen",
          "Erledigt-Klick aus der Liste — kein Wechsel in den Lead nötig",
        ]}
        sections={[{
          title: "Felder",
          items: [
            { label: "Titel", description: 'Kurze Handlungsanweisung, z. B. „Rückruf 14 Uhr".' },
            { label: "Lead", description: "Verknüpfter Lead — Sprung in den Lead per Klick." },
            { label: "Fällig am", description: "Sortierung nach Dringlichkeit." },
            { label: "Status", description: "offen, in Arbeit, erledigt." },
          ],
        }]}
      />

      <Card className="p-3 flex flex-wrap items-center gap-4">
        <div className="flex items-center gap-2">
          <Switch id="mine" checked={mineOnly} onCheckedChange={setMineOnly} />
          <Label htmlFor="mine" className="cursor-pointer text-sm">Nur meine Aufgaben</Label>
        </div>
        <div className="flex items-center gap-2">
          <Switch id="hide-done" checked={hideDone} onCheckedChange={setHideDone} />
          <Label htmlFor="hide-done" className="cursor-pointer text-sm">Erledigte ausblenden</Label>
        </div>
        <div className="ml-auto text-xs text-muted-foreground">{filtered.length} angezeigt · {data?.length ?? 0} gesamt</div>
      </Card>

      <Card>
        <div className="overflow-x-auto">
        <table className="w-full text-sm min-w-[560px]">
          <thead className="bg-muted/50 text-xs uppercase text-muted-foreground"><tr>
            <th className="text-left p-3">Titel</th><th className="text-left p-3">Lead</th>
            <th className="text-left p-3">Fällig</th>
            <th className="text-left p-3">Zuständig</th>
            <th className="text-left p-3">Status</th><th></th>
          </tr></thead>
          <tbody>
            {isLoading && <tr><td colSpan={6} className="p-6 text-center text-muted-foreground">Wird geladen …</td></tr>}
            {!isLoading && filtered.length === 0 && <tr><td colSpan={6} className="p-10 text-center text-muted-foreground">Keine Aufgaben in dieser Ansicht. Filter oben anpassen oder neue Aufgabe anlegen.</td></tr>}
            {filtered.map((t: any) => {
              const meta = STATUS_META[t.status] ?? STATUS_META.open;
              const isDone = t.status === "done";
              return (
                <tr
                  key={t.id}
                  className={cn(
                    "border-t hover:bg-muted/30 cursor-pointer transition",
                    isDone && "opacity-60 bg-muted/20",
                  )}
                  onClick={() => setEditing(t)}
                >
                  <td className={cn("p-3 font-medium", isDone && "line-through text-muted-foreground")}>
                    <div className="flex items-center gap-2">
                      {isDone && <Check className="h-4 w-4 text-emerald-600 shrink-0" />}
                      <span>{t.title}</span>
                    </div>
                  </td>
                  <td className="p-3 text-muted-foreground">{t.deals?.title ?? "—"}</td>
                  <td className="p-3">{t.due_at ? new Date(t.due_at).toLocaleString("de-DE") : "—"}</td>
                  <td className="p-3" onClick={(e) => e.stopPropagation()}>
                    {(() => {
                      const a = t.assigned_to ? memberById.get(t.assigned_to) : null;
                      const label = a?.full_name || a?.email || (t.assigned_to ? "Unbekannt" : "Niemand");
                      return (
                        <Select
                          value={t.assigned_to ?? "none"}
                          onValueChange={(v) => changeAssignee.mutate({ id: t.id, userId: v === "none" ? null : v })}
                          disabled={changeAssignee.isPending}
                        >
                          <SelectTrigger className="h-8 w-[180px] text-xs">
                            <div className="flex items-center gap-2 min-w-0">
                              {t.assigned_to ? (
                                <Avatar className="h-5 w-5 shrink-0">
                                  <AvatarFallback className="text-[10px]">{initials(a?.full_name, a?.email)}</AvatarFallback>
                                </Avatar>
                              ) : null}
                              <span className="truncate">{label}</span>
                            </div>
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="none">Niemand</SelectItem>
                            {user?.id && !memberById.has(user.id) ? null : null}
                            {(members ?? []).map((m: any) => (
                              <SelectItem key={m.id} value={m.id}>
                                {(m.full_name || m.email) + (m.id === user?.id ? " (ich)" : "")}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      );
                    })()}
                  </td>
                  <td className="p-3" onClick={(e) => e.stopPropagation()}>
                    <Select
                      value={t.status ?? "open"}
                      onValueChange={(v) => changeStatus.mutate({ id: t.id, status: v })}
                      disabled={changeStatus.isPending}
                    >
                      <SelectTrigger className={cn("h-8 w-[140px] text-xs", meta.className)}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {Object.entries(STATUS_META).map(([value, m]) => (
                          <SelectItem key={value} value={value}>{m.label}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </td>
                  <td className="p-3 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                    {!isDone && (
                      <Button size="sm" variant="ghost" title="Erledigen" onClick={() => done.mutate(t.id)}>
                        <CheckCircle2 className="h-4 w-4" />
                      </Button>
                    )}
                    <Button size="sm" variant="ghost" title="Bearbeiten" onClick={() => setEditing(t)}>
                      <Pencil className="h-4 w-4" />
                    </Button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        </div>
      </Card>
      <EditTaskDialog task={editing} open={!!editing} onOpenChange={(o) => { if (!o) setEditing(null); }} />
    </div>
  );
}
