import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { LeadCombobox, type LeadPick } from "@/components/LeadCombobox";

interface Props {
  caseId?: string | null;
  contactId?: string | null;
  trigger?: React.ReactNode;
  onCreated?: () => void;
}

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

export function NewTaskDialog({ caseId, contactId, trigger, onCreated }: Props) {
  const { user, membership } = useAuth();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [dueAt, setDueAt] = useState("");
  const [priority, setPriority] = useState("medium");
  const [type, setType] = useState("follow_up");
  const [assignedTo, setAssignedTo] = useState<string>("self");
  const [link, setLink] = useState<LeadPick>({ caseId: caseId ?? null, contactId: contactId ?? null, label: null });
  const orgId = membership?.organization_id;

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

  const create = useMutation({
    mutationFn: async () => {
      if (!orgId || !user) throw new Error("Keine aktive Organisation/Anmeldung.");
      if (!title.trim()) throw new Error("Bitte einen Titel angeben.");
      const assignee = assignedTo === "self" ? user.id : assignedTo;
      const payload: Record<string, any> = {
        organization_id: orgId,
        title: title.trim(),
        description: description.trim() || null,
        due_at: dueAt ? new Date(dueAt).toISOString() : null,
        priority,
        type,
        assigned_to: assignee,
        created_by: user.id,
        case_id: link.caseId,
        contact_id: link.contactId,
      };
      const { error } = await supabase.from("tasks").insert(payload);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Aufgabe angelegt");
      qc.invalidateQueries({ queryKey: ["tasks"] });
      qc.invalidateQueries({ queryKey: ["lead", link.caseId ?? caseId] });
      setTitle(""); setDescription(""); setDueAt(""); setPriority("medium"); setType("follow_up"); setAssignedTo("self");
      setLink({ caseId: caseId ?? null, contactId: contactId ?? null, label: null });
      setOpen(false);
      onCreated?.();
    },
    onError: (e: any) => toast.error(e?.message ?? "Konnte Aufgabe nicht anlegen"),
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button size="sm"><Plus className="h-4 w-4 mr-1" />Neue Aufgabe</Button>
        )}
      </DialogTrigger>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto p-4 sm:p-6">
        <DialogHeader>
          <DialogTitle>Neue Aufgabe</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div>
            <Label htmlFor="t-title">Titel</Label>
            <Input id="t-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="z. B. Mandant zurückrufen" autoFocus />
          </div>
          <div>
            <Label htmlFor="t-desc">Beschreibung</Label>
            <Textarea id="t-desc" value={description} onChange={(e) => setDescription(e.target.value)} rows={3} />
          </div>
          <div>
            <Label>Kunde / Deal <span className="text-xs text-muted-foreground font-normal">(optional)</span></Label>
            <LeadCombobox value={link} onChange={setLink} />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label htmlFor="t-due">Fällig am</Label>
              <Input id="t-due" type="datetime-local" value={dueAt} onChange={(e) => setDueAt(e.target.value)} />
            </div>
            <div>
              <Label>Zuständig</Label>
              <Select value={assignedTo} onValueChange={setAssignedTo}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="self">Mir selbst</SelectItem>
                  {members?.map((m: any) => (
                    <SelectItem key={m.user_id} value={m.user_id}>
                      {m.profiles?.full_name || m.profiles?.email}
                    </SelectItem>
                  ))}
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
        <DialogFooter className="flex-col-reverse sm:flex-row gap-2">
          <Button variant="ghost" onClick={() => setOpen(false)} className="w-full sm:w-auto">Abbrechen</Button>
          <Button onClick={() => create.mutate()} disabled={create.isPending} className="w-full sm:w-auto">
            {create.isPending ? "Speichern …" : "Aufgabe anlegen"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
