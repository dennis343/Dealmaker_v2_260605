import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import { LeadCombobox, type LeadPick } from "@/components/LeadCombobox";

const PRIORITIES = [
  { value: "low", label: "Niedrig" },
  { value: "medium", label: "Mittel" },
  { value: "high", label: "Hoch" },
  { value: "critical", label: "Kritisch" },
];
const TYPES = [
  { value: "follow_up", label: "Wiedervorlage" },
  { value: "call", label: "Anruf" },
  { value: "email", label: "E-Mail" },
  { value: "appointment", label: "Termin" },
  { value: "other", label: "Sonstiges" },
];
const STATUSES = [
  { value: "open", label: "Offen" },
  { value: "in_progress", label: "In Arbeit" },
  { value: "done", label: "Erledigt" },
  { value: "cancelled", label: "Abgebrochen" },
];

interface Props {
  task: any | null;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}

function toLocalInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function EditTaskDialog({ task, open, onOpenChange }: Props) {
  const { membership } = useAuth();
  const qc = useQueryClient();
  const orgId = membership?.organization_id;

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [dueAt, setDueAt] = useState("");
  const [priority, setPriority] = useState("medium");
  const [type, setType] = useState("follow_up");
  const [status, setStatus] = useState("open");
  const [assignedTo, setAssignedTo] = useState<string>("");
  const [link, setLink] = useState<LeadPick>({ caseId: null, contactId: null, label: null });

  useEffect(() => {
    if (!task) return;
    setTitle(task.title ?? "");
    setDescription(task.description ?? "");
    setDueAt(toLocalInput(task.due_at));
    setPriority(task.priority ?? "medium");
    setType(task.type ?? "follow_up");
    setStatus(task.status ?? "open");
    setAssignedTo(task.assigned_to ?? "");
    setLink({ caseId: task.case_id ?? null, contactId: task.contact_id ?? null, label: null });
  }, [task]);

  const { data: members } = useQuery({
    queryKey: ["org-members-min", orgId],
    enabled: !!orgId && open,
    queryFn: async () => {
      const { data: mems, error } = await supabase
        .from("organization_members")
        .select("user_id")
        .eq("organization_id", orgId!)
        .eq("status", "active")
        .not("user_id", "is", null);
      if (error) throw error;
      const ids = (mems ?? []).map((m: any) => m.user_id).filter(Boolean);
      if (!ids.length) return [];
      const { data: profs, error: pe } = await supabase
        .from("profiles")
        .select("id, full_name, email")
        .in("id", ids);
      if (pe) throw pe;
      return (profs ?? []).map((p: any) => ({ user_id: p.id, profiles: p }));
    },
  });

  const save = useMutation({
    mutationFn: async () => {
      if (!task) return;
      if (!title.trim()) throw new Error("Bitte einen Titel angeben.");
      const wasDone = task.status === "done";
      const isDone = status === "done";
      const payload = {
        title: title.trim(),
        description: description.trim() || null,
        due_at: dueAt ? new Date(dueAt).toISOString() : null,
        priority, type, status,
        assigned_to: assignedTo || null,
        case_id: link.caseId,
        contact_id: link.contactId,
        completed_at: isDone ? (wasDone ? task.completed_at : new Date().toISOString()) : null,
      };
      const { error } = await supabase.from("tasks").update(payload as any).eq("id", task.id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Aufgabe aktualisiert");
      qc.invalidateQueries({ queryKey: ["tasks"] });
      onOpenChange(false);
    },
    onError: (e: any) => toast.error(e?.message ?? "Konnte Aufgabe nicht speichern"),
  });

  const remove = useMutation({
    mutationFn: async () => {
      if (!task) return;
      const { error } = await supabase.from("tasks").delete().eq("id", task.id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Aufgabe gelöscht");
      qc.invalidateQueries({ queryKey: ["tasks"] });
      onOpenChange(false);
    },
    onError: (e: any) => toast.error(e?.message ?? "Konnte Aufgabe nicht löschen"),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto p-4 sm:p-6">
        <DialogHeader>
          <DialogTitle>Aufgabe bearbeiten</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div>
            <Label htmlFor="e-title">Titel</Label>
            <Input id="e-title" value={title} onChange={(e) => setTitle(e.target.value)} autoFocus />
          </div>
          <div>
            <Label htmlFor="e-desc">Beschreibung</Label>
            <Textarea id="e-desc" value={description} onChange={(e) => setDescription(e.target.value)} rows={3} />
          </div>
          <div>
            <Label>Kunde / Deal <span className="text-xs text-muted-foreground font-normal">(optional)</span></Label>
            <LeadCombobox value={link} onChange={setLink} />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label htmlFor="e-due">Fällig am</Label>
              <Input id="e-due" type="datetime-local" value={dueAt} onChange={(e) => setDueAt(e.target.value)} />
            </div>
            <div>
              <Label>Zuständig</Label>
              <Select
                value={assignedTo || "none"}
                onValueChange={(v) => setAssignedTo(v === "none" ? "" : v)}
              >
                <SelectTrigger><SelectValue placeholder="Niemand" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Niemand</SelectItem>
                  {members?.map((m: any) => (
                    <SelectItem key={m.user_id} value={m.user_id}>
                      {m.profiles?.full_name || m.profiles?.email}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Status</Label>
              <Select value={status} onValueChange={setStatus}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {STATUSES.map((p) => <SelectItem key={p.value} value={p.value}>{p.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Priorität</Label>
              <Select value={priority} onValueChange={setPriority}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {PRIORITIES.map((p) => <SelectItem key={p.value} value={p.value}>{p.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Typ</Label>
              <Select value={type} onValueChange={setType}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {TYPES.map((p) => <SelectItem key={p.value} value={p.value}>{p.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>
        <DialogFooter className="flex-col-reverse sm:flex-row sm:justify-between gap-2">
          <Button
            variant="ghost"
            className="text-destructive hover:text-destructive w-full sm:w-auto"
            onClick={() => { if (confirm("Aufgabe wirklich löschen?")) remove.mutate(); }}
            disabled={remove.isPending}
          >
            <Trash2 className="h-4 w-4 mr-1" /> Löschen
          </Button>
          <div className="flex flex-col-reverse sm:flex-row gap-2 w-full sm:w-auto">
            <Button variant="ghost" onClick={() => onOpenChange(false)} className="w-full sm:w-auto">Abbrechen</Button>
            <Button onClick={() => save.mutate()} disabled={save.isPending} className="w-full sm:w-auto">
              {save.isPending ? "Speichern …" : "Speichern"}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
