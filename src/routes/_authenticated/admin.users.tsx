import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  adminSetUserPassword,
  adminSendPasswordReset,
  adminSendCredentials,
  adminInviteAndSendCredentials,
  adminListMemberLogins,
} from "@/lib/admin-users.functions";
import { KeyRound, Mail, Send, MoreHorizontal, Smartphone } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { DeviceManager } from "@/components/DeviceManager";
import {
  ROLE_INFO,
  getRoleInfo,
  diffRolePermissions,
  CAPABILITY_GROUPS,
} from "@/lib/role-descriptions";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card";
import { Info, ShieldCheck, Ban, ChevronsUpDown } from "lucide-react";

export const Route = createFileRoute("/_authenticated/admin/users")({ component: Users });

function Users() {
  const { membership, hasPermission } = useAuth();
  const qc = useQueryClient();
  const [email, setEmail] = useState("");
  const [roleId, setRoleId] = useState("");

  const setPasswordFn = useServerFn(adminSetUserPassword);
  const sendResetFn = useServerFn(adminSendPasswordReset);
  const sendCredsFn = useServerFn(adminSendCredentials);
  const inviteAndSendFn = useServerFn(adminInviteAndSendCredentials);

  const [pwDialog, setPwDialog] = useState<{ id: string; email: string } | null>(null);
  const [credsDialog, setCredsDialog] = useState<{ id: string; email: string } | null>(null);
  const [devicesDialog, setDevicesDialog] = useState<{ userId: string; email: string } | null>(
    null,
  );
  const [newPw, setNewPw] = useState("");
  const [credsPw, setCredsPw] = useState("");
  const [roleChange, setRoleChange] = useState<{
    member_id: string;
    email: string;
    from_name: string | null;
    to_id: string;
    to_name: string;
  } | null>(null);

  const { data: roles } = useQuery({
    queryKey: ["roles"],
    queryFn: async () => (await supabase.from("roles").select("id, name").order("name")).data ?? [],
  });
  const orgId = membership?.organization_id;
  const { data: licenseInfo } = useQuery({
    queryKey: ["license-info", orgId],
    enabled: !!orgId,
    queryFn: async () => {
      const [{ data: limit }, { data: used }, { data: org }] = await Promise.all([
        supabase.rpc("org_seat_limit", { _org_id: orgId! }),
        supabase.rpc("org_seats_used", { _org_id: orgId! }),
        supabase.from("organizations").select("current_plan, seat_limit_override").eq("id", orgId!).maybeSingle(),
      ]);
      return {
        limit: (limit as unknown as number) ?? 0,
        used: (used as unknown as number) ?? 0,
        plan: org?.current_plan ?? "starter",
        override: org?.seat_limit_override ?? null,
      };
    },
  });
  const { data: members } = useQuery({
    queryKey: ["members"],
    queryFn: async () =>
      (
        await supabase
          .from("organization_members")
          .select("id, email, status, joined_at, role_id, user_id, roles(name)")
          .order("created_at", { ascending: false })
      ).data ?? [],
  });
  const listLoginsFn = useServerFn(adminListMemberLogins);
  const { data: logins } = useQuery({
    queryKey: ["member-logins", orgId],
    enabled: !!orgId,
    queryFn: async () => (await listLoginsFn({})) as Record<string, { created_at: string | null; last_sign_in_at: string | null }>,
    staleTime: 60_000,
  });
  const invite = useMutation({
    mutationFn: async () => {
      if (!membership) throw new Error("Keine Organisation");
      await inviteAndSendFn({
        data: {
          email: email.toLowerCase().trim(),
          role_id: roleId,
          login_url: `${window.location.origin}/login`,
        },
      });
    },
    onSuccess: () => {
      toast.success(`${email} eingeladen und Zugangsdaten versendet.`);
      setEmail("");
      qc.invalidateQueries({ queryKey: ["members"] }); qc.invalidateQueries({ queryKey: ["license-info"] });
    },
    onError: (e: any) => toast.error(e.message),
  });
  const toggle = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: string }) => {
      const next = status === "active" ? "disabled" : "active";
      const { error } = await supabase
        .from("organization_members")
        .update({ status: next })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Status aktualisiert");
      qc.invalidateQueries({ queryKey: ["members"] }); qc.invalidateQueries({ queryKey: ["license-info"] });
    },
  });
  const setRole = useMutation({
    mutationFn: async ({ id, role_id }: { id: string; role_id: string }) => {
      const { error } = await supabase
        .from("organization_members")
        .update({ role_id })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Rolle aktualisiert");
      qc.invalidateQueries({ queryKey: ["members"] }); qc.invalidateQueries({ queryKey: ["license-info"] });
    },
  });

  const setPwM = useMutation({
    mutationFn: async () =>
      setPasswordFn({ data: { member_id: pwDialog!.id, new_password: newPw } }),
    onSuccess: () => {
      toast.success(`Passwort für ${pwDialog?.email} gesetzt`);
      setPwDialog(null);
      setNewPw("");
    },
    onError: (e: any) => toast.error(e.message ?? "Fehler"),
  });
  const sendResetM = useMutation({
    mutationFn: async (member: { id: string; email: string }) =>
      sendResetFn({
        data: { member_id: member.id, redirect_to: `${window.location.origin}/reset-password` },
      }),
    onSuccess: (_, m) => toast.success(`Reset-Link an ${m.email} gesendet`),
    onError: (e: any) => toast.error(e.message ?? "Fehler"),
  });
  const sendCredsM = useMutation({
    mutationFn: async () =>
      sendCredsFn({
        data: {
          member_id: credsDialog!.id,
          custom_password: credsPw || undefined,
          login_url: `${window.location.origin}/login`,
        },
      }),
    onSuccess: () => {
      toast.success(`Zugangsdaten an ${credsDialog?.email} gesendet`);
      setCredsDialog(null);
      setCredsPw("");
      qc.invalidateQueries({ queryKey: ["members"] }); qc.invalidateQueries({ queryKey: ["license-info"] });
    },
    onError: (e: any) => toast.error(e.message ?? "Fehler"),
  });

  const [filter, setFilter] = useState<string>("all");
  const [search, setSearch] = useState("");

  useEffect(() => {
    const channel = supabase
      .channel(`admin-users-live-${membership?.organization_id ?? "global"}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "paired_devices" }, () =>
        qc.invalidateQueries({ queryKey: ["members"] }),
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [membership?.organization_id, qc]);

  if (!hasPermission("manage_users"))
    return (
      <Card className="p-6">
        <p className="text-sm">Keine Berechtigung.</p>
      </Card>
    );

  const counts = {
    total: members?.length ?? 0,
    active: members?.filter((m: any) => m.status === "active").length ?? 0,
    pending: members?.filter((m: any) => m.status === "pending").length ?? 0,
    invited: members?.filter((m: any) => m.status === "invited").length ?? 0,
    disabled: members?.filter((m: any) => m.status === "disabled").length ?? 0,
    noAccount: members?.filter((m: any) => !m.user_id).length ?? 0,
  };

  const filtered = (members ?? []).filter((m: any) => {
    if (filter !== "all" && m.status !== filter) return false;
    if (search && !m.email.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  const statusLabel: Record<string, string> = {
    active: "Aktiv",
    pending: "Warteliste",
    invited: "Eingeladen",
    disabled: "Deaktiviert",
  };

  return (
    <div className="space-y-4">
      {/* Stats bar */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <button
          onClick={() => setFilter("all")}
          className={`text-left p-4 rounded-lg border transition-colors ${filter === "all" ? "border-primary bg-primary/5" : "bg-card hover:bg-muted/40"}`}
        >
          <div className="text-2xl font-serif">{counts.total}</div>
          <div className="text-xs text-muted-foreground uppercase tracking-wide">Gesamt</div>
        </button>
        <button
          onClick={() => setFilter("active")}
          className={`text-left p-4 rounded-lg border transition-colors ${filter === "active" ? "border-primary bg-primary/5" : "bg-card hover:bg-muted/40"}`}
        >
          <div className="text-2xl font-serif text-emerald-600">{counts.active}</div>
          <div className="text-xs text-muted-foreground uppercase tracking-wide">Aktiv</div>
        </button>
        <button
          onClick={() => setFilter("pending")}
          className={`text-left p-4 rounded-lg border transition-colors ${filter === "pending" ? "border-amber-500 bg-amber-500/10" : counts.pending > 0 ? "border-amber-500/40 bg-amber-500/5 hover:bg-amber-500/10" : "bg-card hover:bg-muted/40"}`}
        >
          <div className="text-2xl font-serif text-amber-600 flex items-center gap-2">
            {counts.pending}
            {counts.pending > 0 && (
              <span className="inline-block h-2 w-2 rounded-full bg-amber-500 animate-pulse" />
            )}
          </div>
          <div className="text-xs text-muted-foreground uppercase tracking-wide">Warteliste</div>
        </button>
        <button
          onClick={() => setFilter("invited")}
          className={`text-left p-4 rounded-lg border transition-colors ${filter === "invited" ? "border-primary bg-primary/5" : "bg-card hover:bg-muted/40"}`}
        >
          <div className="text-2xl font-serif">{counts.invited}</div>
          <div className="text-xs text-muted-foreground uppercase tracking-wide">Eingeladen</div>
        </button>
        <button
          onClick={() => setFilter("disabled")}
          className={`text-left p-4 rounded-lg border transition-colors ${filter === "disabled" ? "border-primary bg-primary/5" : "bg-card hover:bg-muted/40"}`}
        >
          <div className="text-2xl font-serif text-muted-foreground">{counts.disabled}</div>
          <div className="text-xs text-muted-foreground uppercase tracking-wide">Deaktiviert</div>
        </button>
      </div>

      {counts.pending > 0 && (
        <Card className="p-4 border-amber-500/50 bg-amber-500/5">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div>
              <div className="font-medium text-amber-700 dark:text-amber-400">
                {counts.pending} Nutzer wartet/warten auf Freigabe
              </div>
              <div className="text-xs text-muted-foreground">
                Weise eine Rolle zu und aktiviere den Nutzer, um ihm Zugriff zu gewähren.
              </div>
            </div>
            <Button size="sm" variant="outline" onClick={() => setFilter("pending")}>
              Warteliste anzeigen
            </Button>
          </div>
        </Card>
      )}

      {licenseInfo && (() => {
        const free = Math.max(licenseInfo.limit - licenseInfo.used, 0);
        const pct = licenseInfo.limit > 0 ? Math.min((licenseInfo.used / licenseInfo.limit) * 100, 100) : 0;
        const tone = free === 0 ? "border-destructive/50 bg-destructive/5" : free <= 1 ? "border-amber-500/50 bg-amber-500/5" : "";
        return (
          <Card className={`p-4 ${tone}`}>
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div>
                <div className="text-xs uppercase tracking-wide text-muted-foreground">Lizenzen ({String(licenseInfo.plan)})</div>
                <div className="font-serif text-lg">{licenseInfo.used} / {licenseInfo.limit} belegt · {free} frei</div>
                <div className="text-xs text-muted-foreground">Free User zählen nicht gegen das Lizenz-Limit. Bei vollem Kontingent Tarif anheben oder Lizenz freigeben.</div>
              </div>
              <div className="w-48 h-2 bg-muted rounded">
                <div className="h-2 rounded bg-primary" style={{ width: `${pct}%` }} />
              </div>
            </div>
          </Card>
        );
      })()}

      <Card className="p-5">
        <h2 className="font-serif text-lg mb-3">Nutzer einladen</h2>
        <p className="text-xs text-muted-foreground mb-3">
          Lege die E-Mail vorab an. Anschließend kannst Du dem Nutzer per E-Mail die Zugangsdaten
          oder einen Reset-Link senden.
        </p>
        <div className="flex gap-3 items-end flex-wrap">
          <div className="flex-1 min-w-[200px]">
            <Label>E-Mail</Label>
            <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div className="min-w-[180px]">
            <Label>Rolle</Label>
            <Select value={roleId} onValueChange={setRoleId}>
              <SelectTrigger>
                <SelectValue placeholder="Rolle wählen" />
              </SelectTrigger>
              <SelectContent>
                {roles?.map((r) => (
                  <SelectItem key={r.id} value={r.id}>
                    {r.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button onClick={() => invite.mutate()} disabled={!email || !roleId || invite.isPending}>
            Einladen
          </Button>
        </div>
      </Card>

      <Card className="p-5">
        <div className="flex items-center justify-between gap-2 mb-2">
          <div>
            <h2 className="font-serif text-lg flex items-center gap-2">
              <Info className="h-4 w-4 text-muted-foreground" />
              Rollen-Übersicht
            </h2>
            <p className="text-xs text-muted-foreground">
              Was kann eine Rolle – und was bewusst nicht? Klick auf eine Rolle für die Details.
            </p>
          </div>
          <ChevronsUpDown className="h-4 w-4 text-muted-foreground" />
        </div>
        <Tabs defaultValue="descriptions" className="w-full">
          <TabsList>
            <TabsTrigger value="descriptions">Beschreibungen</TabsTrigger>
            <TabsTrigger value="matrix">Permissions-Matrix</TabsTrigger>
          </TabsList>
          <TabsContent value="descriptions">
            <Accordion type="multiple" className="w-full">
              {Object.entries(ROLE_INFO).map(([name, info]) => (
                <AccordionItem key={name} value={name}>
                  <AccordionTrigger className="hover:no-underline py-3">
                    <div className="flex items-center gap-3 text-left">
                      <Badge variant="outline" className="font-medium">{name}</Badge>
                      <span className="text-xs text-muted-foreground line-clamp-1">{info.summary}</span>
                    </div>
                  </AccordionTrigger>
                  <AccordionContent>
                    <div className="grid sm:grid-cols-2 gap-4 pt-1">
                      <div>
                        <div className="flex items-center gap-1.5 text-xs uppercase tracking-wide text-emerald-700 dark:text-emerald-400 font-semibold mb-2">
                          <ShieldCheck className="h-3.5 w-3.5" /> Darf
                        </div>
                        <ul className="text-sm space-y-1 text-foreground/90">
                          {info.can.map((c, i) => (
                            <li key={i} className="flex gap-2"><span className="text-emerald-600">✓</span><span>{c}</span></li>
                          ))}
                        </ul>
                      </div>
                      <div>
                        <div className="flex items-center gap-1.5 text-xs uppercase tracking-wide text-destructive font-semibold mb-2">
                          <Ban className="h-3.5 w-3.5" /> Darf nicht
                        </div>
                        <ul className="text-sm space-y-1 text-foreground/90">
                          {info.cannot.map((c, i) => (
                            <li key={i} className="flex gap-2"><span className="text-destructive">✕</span><span>{c}</span></li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  </AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
          </TabsContent>
          <TabsContent value="matrix">
            <div className="overflow-x-auto -mx-5 px-5">
              <table className="text-xs border-separate border-spacing-0 min-w-full">
                <thead className="sticky top-0 bg-card z-10">
                  <tr>
                    <th className="text-left p-2 font-semibold sticky left-0 bg-card border-b min-w-[220px]">Berechtigung</th>
                    {Object.keys(ROLE_INFO).map((rn) => (
                      <th
                        key={rn}
                        className="p-2 border-b font-medium text-muted-foreground text-center whitespace-nowrap"
                        title={ROLE_INFO[rn].summary}
                      >
                        <span className="[writing-mode:vertical-rl] rotate-180 inline-block py-1">{rn}</span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {CAPABILITY_GROUPS.flatMap((g) => [
                    <tr key={`g-${g.group}`}>
                      <td
                        colSpan={1 + Object.keys(ROLE_INFO).length}
                        className="p-2 pt-3 text-[11px] uppercase tracking-wide text-muted-foreground bg-muted/30"
                      >
                        {g.group}
                      </td>
                    </tr>,
                    ...g.items.map((item) => (
                      <tr key={item.key} className="hover:bg-muted/20">
                        <td className="p-2 border-b sticky left-0 bg-card">{item.label}</td>
                        {Object.keys(ROLE_INFO).map((rn) => {
                          const ok = ROLE_INFO[rn].matrix[item.key];
                          return (
                            <td key={rn} className="p-2 border-b text-center">
                              {ok ? (
                                <span className="text-emerald-600 font-semibold" aria-label="erlaubt">✓</span>
                              ) : (
                                <span className="text-destructive/70" aria-label="nicht erlaubt">✕</span>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    )),
                  ])}
                </tbody>
              </table>
            </div>
            <p className="text-[11px] text-muted-foreground mt-3">
              ✓ = Aktion ist erlaubt · ✕ = Aktion ist gesperrt. Tooltip auf der Rolle zeigt die Kurzbeschreibung.
            </p>
          </TabsContent>
        </Tabs>
      </Card>

      <Card>
        <div className="p-3 border-b flex items-center gap-2">
          <Input
            placeholder="Nach E-Mail suchen…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="max-w-xs h-9"
          />
          <div className="text-xs text-muted-foreground ml-auto">
            {filtered.length} von {counts.total} angezeigt
          </div>
        </div>
        <table className="w-full text-sm hidden md:table">
          <thead className="bg-muted/50 text-xs uppercase text-muted-foreground">
            <tr>
              <th className="text-left p-3">E-Mail</th>
              <th className="text-left p-3">Rolle</th>
              <th className="text-left p-3">Status</th>
              <th className="text-left p-3">Erstmalig</th>
              <th className="text-left p-3">Letztmalig</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 && (
              <tr>
                <td colSpan={6} className="p-6 text-center text-sm text-muted-foreground">
                  Keine Nutzer gefunden.
                </td>
              </tr>
            )}
            {filtered.map((m: any) => (
              <tr
                key={m.id}
                className={`border-t ${m.status === "pending" ? "bg-amber-500/5" : ""}`}
              >
                <td className="p-3 font-medium">
                  <div className="flex items-center gap-2">
                    {m.status === "pending" && (
                      <span
                        className="inline-block h-2 w-2 rounded-full bg-amber-500"
                        title="Warteliste"
                      />
                    )}
                    {m.email}
                  </div>
                </td>
                <td className="p-3">
                  <div className="flex items-center gap-1.5">
                    <Select
                      value={m.role_id ?? ""}
                      onValueChange={(v) => {
                        if (v === m.role_id) return;
                        const targetRole = roles?.find((r) => r.id === v);
                        if (!targetRole) return;
                        setRoleChange({
                          member_id: m.id,
                          email: m.email,
                          from_name: m.roles?.name ?? null,
                          to_id: v,
                          to_name: targetRole.name,
                        });
                      }}
                    >
                      <SelectTrigger className="h-8">
                        <SelectValue placeholder={m.roles?.name ?? "—"} />
                      </SelectTrigger>
                      <SelectContent>
                        {roles?.map((r) => (
                          <SelectItem key={r.id} value={r.id}>
                            {r.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {(() => {
                      const info = getRoleInfo(m.roles?.name);
                      if (!info) return null;
                      return (
                        <HoverCard openDelay={120}>
                          <HoverCardTrigger asChild>
                            <button
                              type="button"
                              aria-label={`Rechte für ${m.roles?.name}`}
                              className="text-muted-foreground hover:text-foreground transition shrink-0"
                            >
                              <Info className="h-3.5 w-3.5" />
                            </button>
                          </HoverCardTrigger>
                          <HoverCardContent className="w-80 text-xs space-y-2" side="right">
                            <div className="font-semibold text-sm">{m.roles?.name}</div>
                            <div className="text-muted-foreground">{info.summary}</div>
                            <div>
                              <div className="font-semibold text-emerald-700 dark:text-emerald-400 mb-1">Darf</div>
                              <ul className="space-y-0.5">
                                {info.can.slice(0, 4).map((c, i) => (
                                  <li key={i}>✓ {c}</li>
                                ))}
                              </ul>
                            </div>
                            <div>
                              <div className="font-semibold text-destructive mb-1">Darf nicht</div>
                              <ul className="space-y-0.5">
                                {info.cannot.slice(0, 3).map((c, i) => (
                                  <li key={i}>✕ {c}</li>
                                ))}
                              </ul>
                            </div>
                          </HoverCardContent>
                        </HoverCard>
                      );
                    })()}
                  </div>
                </td>
                <td className="p-3">
                  <div className="flex flex-col gap-1 items-start">
                    <Badge
                      variant={
                        m.status === "active"
                          ? "default"
                          : m.status === "pending"
                            ? "secondary"
                            : m.status === "invited"
                              ? "secondary"
                              : "outline"
                      }
                      className={
                        m.status === "pending"
                          ? "bg-amber-500 text-white hover:bg-amber-500/90"
                          : ""
                      }
                    >
                      {statusLabel[m.status] ?? m.status}
                    </Badge>
                    {!m.user_id && (
                      <Badge
                        variant="destructive"
                        title="Es existiert noch kein Auth-Konto. Sende Zugangsdaten, damit der Nutzer sich anmelden kann."
                      >
                        Kein Konto
                      </Badge>
                    )}
                  </div>
                </td>
                <td className="p-3 text-muted-foreground whitespace-nowrap">
                  {logins?.[m.user_id]?.created_at
                    ? new Date(logins[m.user_id]!.created_at!).toLocaleDateString("de-DE")
                    : m.joined_at
                      ? new Date(m.joined_at).toLocaleDateString("de-DE")
                      : "—"}
                </td>
                <td className="p-3 text-muted-foreground whitespace-nowrap">
                  {logins?.[m.user_id]?.last_sign_in_at
                    ? new Date(logins[m.user_id]!.last_sign_in_at!).toLocaleDateString("de-DE")
                    : "—"}
                </td>
                <td className="p-3 text-right">
                  <div className="flex gap-1 justify-end">
                    {m.status === "pending" ? (
                      <Button
                        size="sm"
                        onClick={() => toggle.mutate({ id: m.id, status: m.status })}
                        disabled={!m.role_id}
                        title={!m.role_id ? "Bitte zuerst eine Rolle zuweisen" : "Nutzer freigeben"}
                      >
                        Freigeben
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => toggle.mutate({ id: m.id, status: m.status })}
                      >
                        {m.status === "active" ? "Deaktivieren" : "Aktivieren"}
                      </Button>
                    )}
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button size="sm" variant="ghost">
                          <MoreHorizontal className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem
                          onClick={() => setCredsDialog({ id: m.id, email: m.email })}
                        >
                          <Send className="h-4 w-4 mr-2" /> Zugangsdaten senden
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onClick={() => sendResetM.mutate({ id: m.id, email: m.email })}
                        >
                          <Mail className="h-4 w-4 mr-2" /> Reset-Link senden
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem onClick={() => setPwDialog({ id: m.id, email: m.email })}>
                          <KeyRound className="h-4 w-4 mr-2" /> Passwort setzen
                        </DropdownMenuItem>
                        {m.user_id && (
                          <DropdownMenuItem
                            onClick={() => setDevicesDialog({ userId: m.user_id, email: m.email })}
                          >
                            <Smartphone className="h-4 w-4 mr-2" /> Geräte verwalten
                          </DropdownMenuItem>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {/* Mobile card view */}
        <ul className="md:hidden divide-y">
          {filtered.length === 0 && (
            <li className="p-6 text-center text-sm text-muted-foreground">Keine Nutzer gefunden.</li>
          )}
          {filtered.map((m: any) => {
            const first = logins?.[m.user_id]?.created_at ?? m.joined_at;
            const last = logins?.[m.user_id]?.last_sign_in_at;
            return (
              <li key={m.id} className={`p-3 space-y-2 ${m.status === "pending" ? "bg-amber-500/5" : ""}`}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="font-medium text-sm break-all flex items-center gap-1.5">
                      {m.status === "pending" && <span className="inline-block h-2 w-2 rounded-full bg-amber-500 shrink-0" />}
                      {m.email}
                    </div>
                    <div className="flex flex-wrap gap-1 mt-1.5">
                      <Badge
                        variant={m.status === "active" ? "default" : "outline"}
                        className={m.status === "pending" ? "bg-amber-500 text-white hover:bg-amber-500/90" : ""}
                      >
                        {statusLabel[m.status] ?? m.status}
                      </Badge>
                      {!m.user_id && <Badge variant="destructive">Kein Konto</Badge>}
                    </div>
                  </div>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button size="sm" variant="ghost" className="shrink-0">
                        <MoreHorizontal className="h-4 w-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onClick={() => setCredsDialog({ id: m.id, email: m.email })}>
                        <Send className="h-4 w-4 mr-2" /> Zugangsdaten senden
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => sendResetM.mutate({ id: m.id, email: m.email })}>
                        <Mail className="h-4 w-4 mr-2" /> Reset-Link senden
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem onClick={() => setPwDialog({ id: m.id, email: m.email })}>
                        <KeyRound className="h-4 w-4 mr-2" /> Passwort setzen
                      </DropdownMenuItem>
                      {m.user_id && (
                        <DropdownMenuItem onClick={() => setDevicesDialog({ userId: m.user_id, email: m.email })}>
                          <Smartphone className="h-4 w-4 mr-2" /> Geräte verwalten
                        </DropdownMenuItem>
                      )}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
                <div>
                  <Label className="text-[10px] uppercase text-muted-foreground">Rolle</Label>
                  <Select
                    value={m.role_id ?? ""}
                    onValueChange={(v) => {
                      if (v === m.role_id) return;
                      const targetRole = roles?.find((r) => r.id === v);
                      if (!targetRole) return;
                      setRoleChange({
                        member_id: m.id,
                        email: m.email,
                        from_name: m.roles?.name ?? null,
                        to_id: v,
                        to_name: targetRole.name,
                      });
                    }}
                  >
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue placeholder={m.roles?.name ?? "—"} />
                    </SelectTrigger>
                    <SelectContent>
                      {roles?.map((r) => (
                        <SelectItem key={r.id} value={r.id}>{r.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <div className="text-[10px] uppercase text-muted-foreground">Erstmalig</div>
                    <div>{first ? new Date(first).toLocaleDateString("de-DE") : "—"}</div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase text-muted-foreground">Letztmalig</div>
                    <div>{last ? new Date(last).toLocaleDateString("de-DE") : "—"}</div>
                  </div>
                </div>
                <div className="pt-1">
                  {m.status === "pending" ? (
                    <Button
                      size="sm"
                      className="w-full"
                      onClick={() => toggle.mutate({ id: m.id, status: m.status })}
                      disabled={!m.role_id}
                    >
                      Freigeben
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      variant="outline"
                      className="w-full"
                      onClick={() => toggle.mutate({ id: m.id, status: m.status })}
                    >
                      {m.status === "active" ? "Deaktivieren" : "Aktivieren"}
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </Card>

      {/* Set password dialog */}
      <Dialog
        open={!!pwDialog}
        onOpenChange={(o) => {
          if (!o) {
            setPwDialog(null);
            setNewPw("");
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Passwort setzen</DialogTitle>
            <DialogDescription>
              Neues Passwort für <strong>{pwDialog?.email}</strong>. Mindestens 8 Zeichen.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label>Neues Passwort</Label>
            <Input type="text" value={newPw} onChange={(e) => setNewPw(e.target.value)} autoFocus />
            <p className="text-xs text-muted-foreground">
              Der Nutzer wird nicht automatisch informiert. Verwende „Zugangsdaten senden", wenn der
              Nutzer das Passwort per E-Mail erhalten soll.
            </p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPwDialog(null)}>
              Abbrechen
            </Button>
            <Button disabled={newPw.length < 8 || setPwM.isPending} onClick={() => setPwM.mutate()}>
              Passwort setzen
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Send credentials dialog */}
      <Dialog
        open={!!credsDialog}
        onOpenChange={(o) => {
          if (!o) {
            setCredsDialog(null);
            setCredsPw("");
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Zugangsdaten senden</DialogTitle>
            <DialogDescription>
              Erzeugt ein neues Passwort für <strong>{credsDialog?.email}</strong> und sendet die
              Zugangsdaten per E-Mail. Falls noch kein Auth-Konto besteht, wird es automatisch
              angelegt.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label>Eigenes Passwort (optional)</Label>
            <Input
              type="text"
              placeholder="Leer lassen, um automatisch zu generieren"
              value={credsPw}
              onChange={(e) => setCredsPw(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              Mindestens 8 Zeichen, falls eigenes Passwort gewählt wird.
            </p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCredsDialog(null)}>
              Abbrechen
            </Button>
            <Button
              disabled={(credsPw.length > 0 && credsPw.length < 8) || sendCredsM.isPending}
              onClick={() => sendCredsM.mutate()}
            >
              Senden
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Devices dialog */}
      <Dialog
        open={!!devicesDialog}
        onOpenChange={(o) => {
          if (!o) setDevicesDialog(null);
        }}
      >
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Geräte von {devicesDialog?.email}</DialogTitle>
            <DialogDescription>
              Gekoppelte Geräte ansehen, neue hinzufügen oder entfernen.
            </DialogDescription>
          </DialogHeader>
          {devicesDialog && <DeviceManager targetUserId={devicesDialog.userId} />}
        </DialogContent>
      </Dialog>

      {/* Role change confirmation dialog */}
      <Dialog
        open={!!roleChange}
        onOpenChange={(o) => {
          if (!o) setRoleChange(null);
        }}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Rolle ändern</DialogTitle>
            <DialogDescription>
              Du änderst die Rolle von <strong>{roleChange?.email}</strong> von{" "}
              <Badge variant="outline">{roleChange?.from_name ?? "—"}</Badge> zu{" "}
              <Badge variant="outline">{roleChange?.to_name}</Badge>. Bitte prüfe, welche
              Berechtigungen sich dadurch ändern.
            </DialogDescription>
          </DialogHeader>
          {roleChange && (() => {
            const { gained, lost } = diffRolePermissions(
              roleChange.from_name,
              roleChange.to_name,
            );
            const toInfo = getRoleInfo(roleChange.to_name);
            return (
              <div className="space-y-4 text-sm">
                {toInfo && (
                  <p className="text-xs text-muted-foreground">{toInfo.summary}</p>
                )}
                <div className="grid sm:grid-cols-2 gap-4">
                  <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3">
                    <div className="flex items-center gap-1.5 text-xs uppercase tracking-wide text-emerald-700 dark:text-emerald-400 font-semibold mb-2">
                      <ShieldCheck className="h-3.5 w-3.5" /> Erhält neu ({gained.length})
                    </div>
                    {gained.length === 0 ? (
                      <p className="text-xs text-muted-foreground">Keine zusätzlichen Rechte.</p>
                    ) : (
                      <ul className="space-y-1">
                        {gained.map((g) => (
                          <li key={g.key} className="flex gap-2">
                            <span className="text-emerald-600">+</span>
                            <span>{g.label}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3">
                    <div className="flex items-center gap-1.5 text-xs uppercase tracking-wide text-destructive font-semibold mb-2">
                      <Ban className="h-3.5 w-3.5" /> Verliert ({lost.length})
                    </div>
                    {lost.length === 0 ? (
                      <p className="text-xs text-muted-foreground">Keine Rechte gehen verloren.</p>
                    ) : (
                      <ul className="space-y-1">
                        {lost.map((l) => (
                          <li key={l.key} className="flex gap-2">
                            <span className="text-destructive">−</span>
                            <span>{l.label}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
                {gained.length === 0 && lost.length === 0 && (
                  <p className="text-xs text-muted-foreground">
                    Beide Rollen haben identische Berechtigungen – die Änderung ist rein
                    organisatorisch.
                  </p>
                )}
              </div>
            );
          })()}
          <DialogFooter>
            <Button variant="outline" onClick={() => setRoleChange(null)}>
              Abbrechen
            </Button>
            <Button
              disabled={setRole.isPending}
              onClick={() => {
                if (!roleChange) return;
                setRole.mutate(
                  { id: roleChange.member_id, role_id: roleChange.to_id },
                  { onSettled: () => setRoleChange(null) },
                );
              }}
            >
              Rolle übernehmen
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
