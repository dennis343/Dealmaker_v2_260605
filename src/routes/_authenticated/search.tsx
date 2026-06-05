import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { useEffect, useState } from "react";
import { Search as SearchIcon, Loader2 } from "lucide-react";
import { ModuleExplainer } from "@/components/ModuleExplainer";

export const Route = createFileRoute("/_authenticated/search")({ component: GlobalSearch });

function useDebounced<T>(value: T, delay = 150) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return v;
}

function GlobalSearch() {
  const [q, setQ] = useState("");
  const debounced = useDebounced(q, 150);
  const term = debounced.trim();
  const enabled = term.length >= 2;
  const like = `%${term.replace(/[%_]/g, (m) => `\\${m}`)}%`;

  const { data, isFetching } = useQuery({
    queryKey: ["global-search", term],
    queryFn: async () => {
      const [c, d, n, t] = await Promise.all([
        supabase
          .from("contacts")
          .select("id, full_name, email, phone")
          .or(`full_name.ilike.${like},email.ilike.${like},phone.ilike.${like}`)
          .limit(20),
        supabase
          .from("deals")
          .select("id, title, debt_country, contacts(full_name)")
          .or(`title.ilike.${like},free_text.ilike.${like},debt_country.ilike.${like}`)
          .limit(20),
        supabase
          .from("notes")
          .select("id, note_text, case_id, contact_id, created_at")
          .ilike("note_text", like)
          .order("created_at", { ascending: false })
          .limit(20),
        supabase
          .from("tasks")
          .select("id, title, description, case_id, contact_id, status")
          .or(`title.ilike.${like},description.ilike.${like}`)
          .order("created_at", { ascending: false })
          .limit(20),
      ]);
      return {
        contacts: c.data ?? [],
        deals: d.data ?? [],
        notes: n.data ?? [],
        tasks: t.data ?? [],
      };
    },
    enabled,
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: true,
    refetchOnMount: "always",
    placeholderData: (prev) => prev,
  });

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-4xl space-y-6">
      <h1 className="font-serif text-2xl sm:text-3xl">Globale Suche</h1>
      <ModuleExplainer
        intro="Die globale Suche durchsucht in einem Schritt alle relevanten Datenquellen — Kontakte, Leads, Notizen, Aufgaben und Termine. Statt durch Module zu klicken, findest du jeden Datensatz über Name, E-Mail, Telefonnummer, Leadtitel oder Stichwort in Sekunden."
        benefits={[
          "Eine Suchzeile statt fünf — egal wo der Treffer steht",
          "Live-Resultate ab dem zweiten Zeichen, gruppiert nach Datentyp",
          "Direktsprung zum Lead, zur Aufgabe oder zum Termin",
        ]}
        sections={[
          {
            title: "Durchsuchte Felder",
            items: [
              { label: "Kontakte", description: "Name, E-Mail, Telefon." },
              { label: "Leads", description: "Titel, Beschreibung, Anlass." },
              { label: "Notizen", description: "Inhalt aller Lead-Notizen." },
              { label: "Aufgaben", description: "Titel und Beschreibung." },
            ],
          },
        ]}
      />
      <div className="relative">
        <SearchIcon className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
        <Input
          autoFocus
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Name, E-Mail, Telefon, Leadtitel, Notizen, Aufgaben …"
          className="pl-9 h-11"
        />
        {isFetching && enabled && (
          <Loader2 className="absolute right-3 top-3 h-4 w-4 animate-spin text-muted-foreground" />
        )}
      </div>

      {!enabled && (
        <p className="text-sm text-muted-foreground">Mindestens 2 Zeichen eingeben.</p>
      )}

      {enabled && data && (
        <div className="space-y-6">
          <Section title={`Kontakte (${data.contacts.length})`}>
            {data.contacts.map((c: any) => (
              <Link key={c.id} to="/contacts/$id" params={{ id: c.id }}>
                <Card className="p-3 text-sm flex justify-between hover:bg-muted/40">
                  <span className="font-medium">{c.full_name}</span>
                  <span className="text-muted-foreground">{[c.email, c.phone].filter(Boolean).join(" · ")}</span>
                </Card>
              </Link>
            ))}
            {data.contacts.length === 0 && <Empty />}
          </Section>

          <Section title={`Leads (${data.deals.length})`}>
            {data.deals.map((d: any) => (
              <Link key={d.id} to="/leads/$id" params={{ id: d.id }}>
                <Card className="p-3 text-sm flex justify-between hover:bg-muted/40">
                  <span className="font-medium">{d.title || d.contacts?.full_name}</span>
                  <span className="text-muted-foreground">{d.debt_country}</span>
                </Card>
              </Link>
            ))}
            {data.deals.length === 0 && <Empty />}
          </Section>

          <Section title={`Notizen (${data.notes.length})`}>
            {data.notes.map((n: any) => {
              const target = n.case_id
                ? { to: "/leads/$id" as const, params: { id: n.case_id } }
                : n.contact_id
                ? { to: "/contacts/$id" as const, params: { id: n.contact_id } }
                : null;
              const card = (
                <Card className="p-3 text-sm hover:bg-muted/40">
                  <p className="line-clamp-2 whitespace-pre-wrap">{n.note_text}</p>
                </Card>
              );
              return target ? (
                <Link key={n.id} {...target}>{card}</Link>
              ) : (
                <div key={n.id}>{card}</div>
              );
            })}
            {data.notes.length === 0 && <Empty />}
          </Section>

          <Section title={`Aufgaben (${data.tasks.length})`}>
            {data.tasks.map((t: any) => {
              const target = t.case_id
                ? { to: "/leads/$id" as const, params: { id: t.case_id } }
                : t.contact_id
                ? { to: "/contacts/$id" as const, params: { id: t.contact_id } }
                : { to: "/tasks" as const, params: {} };
              return (
                <Link key={t.id} {...(target as any)}>
                  <Card className="p-3 text-sm flex justify-between hover:bg-muted/40">
                    <span className="font-medium">{t.title}</span>
                    <span className="text-muted-foreground">{t.status}</span>
                  </Card>
                </Link>
              );
            })}
            {data.tasks.length === 0 && <Empty />}
          </Section>
        </div>
      )}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="text-xs uppercase tracking-wider text-muted-foreground mb-2">{title}</h2>
      <div className="space-y-1">{children}</div>
    </section>
  );
}

function Empty() {
  return <p className="text-sm text-muted-foreground">Keine Treffer.</p>;
}
