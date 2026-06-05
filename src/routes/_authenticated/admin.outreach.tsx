// Outreach-Konfiguration: Smart-Dialing-Schwellenwerte, Retry-Defaults,
// Verknüpfung zu Fonio-Agenten, Twilio-Telefonie und Skript-A/B-Analytics.
// Settings werden unter dem org-scoped Key "outreach_config" abgelegt.
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import { Phone, Bot, BarChart3, Save, AlertCircle, Megaphone } from "lucide-react";

export const Route = createFileRoute("/_authenticated/admin/outreach")({
  component: OutreachAdminPage,
  head: () => ({ meta: [{ title: "Outreach-Konfiguration" }] }),
});

const SETTINGS_KEY = "outreach_config";

type RetryRule = { enabled: boolean; max_attempts: number; delay_hours: number };
type RetryableOutcome = "mailbox" | "nicht_erreichbar" | "rueckruf";

const RETRY_OUTCOMES: Array<{ key: RetryableOutcome; label: string; hint: string }> = [
  { key: "mailbox",          label: "📨 Mailbox",          hint: "Anrufbeantworter erreicht – schnell nochmal versuchen." },
  { key: "nicht_erreichbar", label: "📵 Nicht erreichbar", hint: "Klingelte ohne Antwort – später am Tag erneut." },
  { key: "rueckruf",         label: "🔄 Rückruf",          hint: "Lead hat um Rückruf gebeten – im vereinbarten Fenster." },
];

type OutreachConfig = {
  retry_max: number;
  retry_delay_hours: number;
  best_time_start: string; // "09:00"
  best_time_end: string;   // "18:00"
  skip_weekends: boolean;
  smart_dialing_enabled: boolean;
  smart_dialing_min_samples: number; // min reaches before slot is suggested
  no_show_grace_minutes: number;
  no_show_reactivation_hours: number;
  outcome_handover_notify: boolean;
  retry_rules: Record<RetryableOutcome, RetryRule>;
};

const DEFAULTS: OutreachConfig = {
  retry_max: 3,
  retry_delay_hours: 24,
  best_time_start: "09:00",
  best_time_end: "18:00",
  skip_weekends: true,
  smart_dialing_enabled: true,
  smart_dialing_min_samples: 3,
  no_show_grace_minutes: 60,
  no_show_reactivation_hours: 24,
  outcome_handover_notify: true,
  retry_rules: {
    mailbox:          { enabled: true, max_attempts: 3, delay_hours: 4 },
    nicht_erreichbar: { enabled: true, max_attempts: 4, delay_hours: 24 },
    rueckruf:         { enabled: true, max_attempts: 2, delay_hours: 24 },
  },
};

function OutreachAdminPage() {
  const { membership, hasPermission } = useAuth();
  const orgId = membership?.organization_id;
  const canManage = hasPermission("manage_organization");
  const qc = useQueryClient();

  const { data: row, isLoading } = useQuery({
    queryKey: ["outreach-config", orgId],
    enabled: !!orgId,
    queryFn: async () => {
      const { data } = await supabase.from("settings")
        .select("value, updated_at")
        .eq("organization_id", orgId!)
        .eq("key", SETTINGS_KEY)
        .maybeSingle();
      return data;
    },
  });

  const [cfg, setCfg] = useState<OutreachConfig>(DEFAULTS);
  useEffect(() => {
    if (row?.value) {
      const stored = row.value as Partial<OutreachConfig>;
      setCfg({
        ...DEFAULTS,
        ...stored,
        retry_rules: { ...DEFAULTS.retry_rules, ...(stored.retry_rules ?? {}) },
      });
    }
  }, [row?.updated_at]);

  const save = useMutation({
    mutationFn: async () => {
      if (!orgId) throw new Error("Keine Organisation");
      const { error } = await supabase.from("settings").upsert({
        organization_id: orgId,
        key: SETTINGS_KEY,
        value: cfg as any,
      }, { onConflict: "organization_id,key" });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Outreach-Konfiguration gespeichert");
      qc.invalidateQueries({ queryKey: ["outreach-config", orgId] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Speichern fehlgeschlagen"),
  });

  const set = <K extends keyof OutreachConfig>(k: K, v: OutreachConfig[K]) =>
    setCfg((c) => ({ ...c, [k]: v }));

  if (!canManage) {
    return (
      <Card className="p-6 max-w-xl">
        <div className="flex items-center gap-2 text-sm">
          <AlertCircle className="h-4 w-4 text-amber-500" />
          Für die Outreach-Konfiguration ist die Berechtigung „Organisation verwalten" nötig.
        </div>
      </Card>
    );
  }

  return (
    <div className="space-y-5 max-w-4xl p-4 sm:p-6">
      <div>
        <h1 className="font-serif text-2xl flex items-center gap-2">
          <Megaphone className="h-5 w-5" /> Kampagnen-Konfiguration
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          Globale Standardwerte für neue Kampagnen (Smart Dialing, Retry, No-Show-Reaktivierung).
          Pro Kampagne können Werte einzeln überschrieben werden.
        </p>
      </div>

      {/* Quick links */}
      <div className="grid sm:grid-cols-3 gap-3">
        <Link to="/admin/telephony" className="block">
          <Card className="p-4 hover:bg-muted/40 transition">
            <div className="flex items-center gap-2 text-sm font-medium"><Phone className="h-4 w-4" /> Telefonie-Anbindung</div>
            <p className="text-xs text-muted-foreground mt-1">Anlage, Nummern, Branded Caller ID, Aufnahme-Regeln</p>
          </Card>
        </Link>
        <Link to="/admin/fonio" className="block">
          <Card className="p-4 hover:bg-muted/40 transition">
            <div className="flex items-center gap-2 text-sm font-medium"><Bot className="h-4 w-4" /> KI-Voice-Agent</div>
            <p className="text-xs text-muted-foreground mt-1">Agenten-Konfiguration, Webhooks, Voice Cloning</p>
          </Card>
        </Link>
        <Link to="/admin/scripts/analytics" className="block">
          <Card className="p-4 hover:bg-muted/40 transition">
            <div className="flex items-center gap-2 text-sm font-medium"><BarChart3 className="h-4 w-4" /> Skript-A/B-Tests</div>
            <p className="text-xs text-muted-foreground mt-1">Versions-Vergleich, Win-Rate, Sektions-Heatmap</p>
          </Card>
        </Link>
      </div>

      {/* Smart Dialing */}
      <Card className="p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-serif text-lg">Smart Dialing</h2>
            <p className="text-xs text-muted-foreground">Optimaler Anrufzeitpunkt aus den letzten erfolgreichen Erreichungen pro Lead.</p>
          </div>
          <Switch
            checked={cfg.smart_dialing_enabled}
            onCheckedChange={(v) => set("smart_dialing_enabled", v)}
          />
        </div>
        <div className="grid sm:grid-cols-3 gap-3">
          <div>
            <Label className="text-xs">Min. Erreichungen für Vorschlag</Label>
            <Input
              type="number" min={1} max={20}
              value={cfg.smart_dialing_min_samples}
              onChange={(e) => set("smart_dialing_min_samples", Math.max(1, Number(e.target.value) || 1))}
              disabled={!cfg.smart_dialing_enabled}
            />
          </div>
          <div>
            <Label className="text-xs">Bevorzugtes Zeitfenster (Start)</Label>
            <Input type="time" value={cfg.best_time_start} onChange={(e) => set("best_time_start", e.target.value)} />
          </div>
          <div>
            <Label className="text-xs">Bevorzugtes Zeitfenster (Ende)</Label>
            <Input type="time" value={cfg.best_time_end} onChange={(e) => set("best_time_end", e.target.value)} />
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Switch checked={cfg.skip_weekends} onCheckedChange={(v) => set("skip_weekends", v)} id="weekend" />
          <Label htmlFor="weekend" className="text-sm cursor-pointer">Wochenenden überspringen</Label>
        </div>
      </Card>

      {/* Retry */}
      <Card className="p-5 space-y-4">
        <div>
          <h2 className="font-serif text-lg">Retry-Standards</h2>
          <p className="text-xs text-muted-foreground">Wie oft und in welchen Abständen werden Leads standardmäßig erneut versucht.</p>
        </div>
        <div className="grid sm:grid-cols-2 gap-3">
          <div>
            <Label className="text-xs">Max. Versuche</Label>
            <Input
              type="number" min={1} max={10}
              value={cfg.retry_max}
              onChange={(e) => set("retry_max", Math.max(1, Number(e.target.value) || 1))}
            />
          </div>
          <div>
            <Label className="text-xs">Wartezeit zwischen Versuchen (Stunden)</Label>
            <Input
              type="number" min={1} max={168}
              value={cfg.retry_delay_hours}
              onChange={(e) => set("retry_delay_hours", Math.max(1, Number(e.target.value) || 24))}
            />
          </div>
        </div>
      </Card>

      {/* Retry-Regeln pro Outcome */}
      <Card className="p-5 space-y-4">
        <div>
          <h2 className="font-serif text-lg">Retry-Regeln pro Outcome</h2>
          <p className="text-xs text-muted-foreground">
            Feinjustierung pro Anrufergebnis: Mailbox darf häufiger und enger getaktet erneut versucht werden, „Nicht erreichbar" wartet länger, „Rückruf" hält sich an die Vereinbarung.
            Diese Werte überschreiben „Retry-Standards" und Kampagnen-Defaults.
          </p>
        </div>
        <div className="space-y-3">
          {RETRY_OUTCOMES.map(({ key, label, hint }) => {
            const r = cfg.retry_rules[key];
            const setRule = (patch: Partial<RetryRule>) =>
              set("retry_rules", { ...cfg.retry_rules, [key]: { ...r, ...patch } });
            return (
              <div key={key} className="rounded-md border p-3 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium">{label}</div>
                    <div className="text-xs text-muted-foreground">{hint}</div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 pt-0.5">
                    <Switch
                      id={`retry-${key}`}
                      checked={r.enabled}
                      onCheckedChange={(v) => setRule({ enabled: v })}
                    />
                    <Label htmlFor={`retry-${key}`} className="text-xs cursor-pointer w-10">
                      {r.enabled ? "Aktiv" : "Aus"}
                    </Label>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label className="text-xs">Max. Versuche</Label>
                    <Input
                      type="number" min={1} max={10} inputMode="numeric"
                      value={r.max_attempts}
                      disabled={!r.enabled}
                      onChange={(e) => setRule({ max_attempts: Math.max(1, Number(e.target.value) || 1) })}
                    />
                  </div>
                  <div>
                    <Label className="text-xs">Wartezeit (Std.)</Label>
                    <Input
                      type="number" min={1} max={168} inputMode="numeric"
                      value={r.delay_hours}
                      disabled={!r.enabled}
                      onChange={(e) => setRule({ delay_hours: Math.max(1, Number(e.target.value) || 1) })}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      {/* No-Show */}
      <Card className="p-5 space-y-4">
        <div>
          <h2 className="font-serif text-lg">No-Show & KI-Übergabe</h2>
          <p className="text-xs text-muted-foreground">Verhalten, wenn ein Termin nicht wahrgenommen wurde oder der KI-Voice-Agent einen qualifizierten Lead übergibt.</p>
        </div>
        <div className="grid sm:grid-cols-2 gap-3">
          <div>
            <Label className="text-xs">Karenzzeit nach Termin (Min.)</Label>
            <Input
              type="number" min={0} max={240}
              value={cfg.no_show_grace_minutes}
              onChange={(e) => set("no_show_grace_minutes", Math.max(0, Number(e.target.value) || 0))}
            />
          </div>
          <div>
            <Label className="text-xs">Reaktivierung nach (Stunden)</Label>
            <Input
              type="number" min={1} max={168}
              value={cfg.no_show_reactivation_hours}
              onChange={(e) => set("no_show_reactivation_hours", Math.max(1, Number(e.target.value) || 24))}
            />
          </div>
        </div>
        <div className="flex items-center gap-2 pt-1">
          <Switch
            id="handover"
            checked={cfg.outcome_handover_notify}
            onCheckedChange={(v) => set("outcome_handover_notify", v)}
          />
          <Label htmlFor="handover" className="text-sm cursor-pointer">
            Bei KI-Übergaben sofort den zuständigen Closer benachrichtigen
          </Label>
        </div>
      </Card>

      <div className="flex sm:justify-end">
        <Button
          onClick={() => save.mutate()}
          disabled={save.isPending || isLoading}
          className="w-full sm:w-auto"
        >
          <Save className="h-4 w-4 mr-1.5" />
          {save.isPending ? "Speichere…" : "Konfiguration speichern"}
        </Button>
      </div>
    </div>
  );
}
