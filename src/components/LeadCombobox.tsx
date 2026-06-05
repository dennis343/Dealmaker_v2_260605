import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import {
  Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList,
} from "@/components/ui/command";
import { Check, ChevronsUpDown, X, Briefcase } from "lucide-react";
import { cn } from "@/lib/utils";

export type LeadPick = { caseId: string | null; contactId: string | null; label: string | null };

interface Props {
  value: LeadPick;
  onChange: (next: LeadPick) => void;
  placeholder?: string;
  disabled?: boolean;
}

type DealRow = {
  id: string;
  title: string | null;
  contact_id: string | null;
  contacts: { full_name: string | null; email: string | null; phone: string | null } | null;
};

function formatDeal(d: DealRow): string {
  const c = d.contacts;
  const person = c?.full_name?.trim() || c?.email || c?.phone || null;
  const title = d.title?.trim() || "Ohne Titel";
  return person ? `${person} · ${title}` : title;
}

export function LeadCombobox({ value, onChange, placeholder = "Kunde oder Deal suchen…", disabled }: Props) {
  const { membership } = useAuth();
  const orgId = membership?.organization_id;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");

  // Resolve current label if not provided
  const { data: currentLabel } = useQuery({
    queryKey: ["lead-combobox-current", value.caseId],
    enabled: !!value.caseId && !value.label,
    queryFn: async () => {
      const { data } = await supabase
        .from("deals")
        .select("id, title, contact_id, contacts(full_name, email, phone)")
        .eq("id", value.caseId!)
        .maybeSingle();
      if (!data) return null;
      return formatDeal(data as any);
    },
  });

  const { data: results, isFetching } = useQuery({
    queryKey: ["lead-combobox-search", orgId, query],
    enabled: !!orgId && open,
    queryFn: async () => {
      let q = supabase
        .from("deals")
        .select("id, title, contact_id, contacts(full_name, email, phone)")
        .eq("organization_id", orgId!)
        .is("deleted_at", null)
        .order("updated_at", { ascending: false })
        .limit(25);
      if (query.trim()) {
        const term = query.trim();
        // search title or related contact (via or filter on joined columns is not supported; do two searches and merge)
        const { data: byTitle } = await supabase
          .from("deals")
          .select("id, title, contact_id, contacts(full_name, email, phone)")
          .eq("organization_id", orgId!)
          .is("deleted_at", null)
          .ilike("title", `%${term}%`)
          .limit(25);
        const { data: byContact } = await supabase
          .from("deals")
          .select("id, title, contact_id, contacts!inner(full_name, email, phone)")
          .eq("organization_id", orgId!)
          .is("deleted_at", null)
          .or(`full_name.ilike.%${term}%,email.ilike.%${term}%,phone.ilike.%${term}%`, { foreignTable: "contacts" })
          .limit(25);
        const map = new Map<string, DealRow>();
        for (const d of (byTitle ?? []) as any[]) map.set(d.id, d);
        for (const d of (byContact ?? []) as any[]) map.set(d.id, d);
        return Array.from(map.values());
      }
      const { data } = await q;
      return (data ?? []) as any as DealRow[];
    },
  });

  const display = useMemo(() => {
    if (value.label) return value.label;
    if (currentLabel) return currentLabel;
    if (value.caseId) return "Verknüpfter Deal";
    return null;
  }, [value, currentLabel]);

  return (
    <div className="flex items-center gap-1">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            role="combobox"
            disabled={disabled}
            className={cn("flex-1 justify-between font-normal", !display && "text-muted-foreground")}
          >
            <span className="flex items-center gap-2 truncate">
              <Briefcase className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{display ?? placeholder}</span>
            </span>
            <ChevronsUpDown className="h-3.5 w-3.5 opacity-50 shrink-0" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="p-0 w-[--radix-popover-trigger-width] min-w-[280px]" align="start">
          <Command shouldFilter={false}>
            <CommandInput
              placeholder="Name, Telefon, E-Mail oder Titel…"
              value={query}
              onValueChange={setQuery}
            />
            <CommandList>
              {isFetching && <div className="p-2 text-xs text-muted-foreground">Suche…</div>}
              {!isFetching && (results?.length ?? 0) === 0 && (
                <CommandEmpty>Keine Treffer.</CommandEmpty>
              )}
              <CommandGroup>
                {(results ?? []).map((d) => {
                  const label = formatDeal(d);
                  const selected = value.caseId === d.id;
                  return (
                    <CommandItem
                      key={d.id}
                      value={d.id}
                      onSelect={() => {
                        onChange({ caseId: d.id, contactId: d.contact_id, label });
                        setOpen(false);
                      }}
                    >
                      <Check className={cn("mr-2 h-3.5 w-3.5", selected ? "opacity-100" : "opacity-0")} />
                      <span className="truncate">{label}</span>
                    </CommandItem>
                  );
                })}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      {value.caseId && !disabled && (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-9 w-9 shrink-0"
          onClick={() => onChange({ caseId: null, contactId: null, label: null })}
          title="Verknüpfung entfernen"
        >
          <X className="h-4 w-4" />
        </Button>
      )}
    </div>
  );
}
