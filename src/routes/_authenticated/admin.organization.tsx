// Organisations-Profil — zentrale Justierung für Branche, Hauptthema,
// Produkte, Tonalität, Absender/Domain, KI-Schalter. Nur Super Admin.
// Inkl. Onboarding-Wizard (Mini-Fragebogen) bei erstem Aufruf.
import { createFileRoute } from "@tanstack/react-router";
import { useAuth } from "@/lib/auth";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useEffect, useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Building2, ShieldCheck, Save, Sparkles, ArrowRight, ArrowLeft, Check, Lock, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { useServerFn } from "@tanstack/react-start";
import { resetDemoEnvironment } from "@/lib/feature-tour.functions";
import { OrgSmtpFallbackCard } from "@/components/OrgSmtpFallbackCard";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";

export const Route = createFileRoute("/_authenticated/admin/organization")({
  component: OrganizationProfilePage,
  head: () => ({ meta: [{ title: "Organisations-Profil" }] }),
});

type ToneProfile = { tone: string; do: string[]; dont: string[]; examples: string };
type AiFlags = { smart_paste: boolean; script_suggestor: boolean; coaching: boolean; call_notes: boolean };
type OrgProfile = {
  id: string;
  name: string;
  primary_color: string | null;
  secondary_color: string | null;
  industry: string | null;
  main_topic: string | null;
  products: string[];
  target_audience: string | null;
  tone_profile: ToneProfile;
  sender_email: string | null;
  domain: string | null;
  ai_feature_flags: AiFlags;
  onboarding_completed_at: string | null;
};

const FLAG_LABELS: { key: keyof AiFlags; label: string; desc: string }[] = [
  { key: "smart_paste", label: "Smart-Einfügen (Skript-Parser)", desc: "Org-Profil als System-Prefix beim Zerlegen eines Skripttextes." },
  { key: "script_suggestor", label: "Skript-Vorschläge aus Top-Calls", desc: "Tonalität & Branche fließen in den Sektions-Generator ein." },
  { key: "coaching", label: "KI-Coaching nach Calls", desc: "Coaching-Prompts berücksichtigen Hauptthema und Tonalität." },
  { key: "call_notes", label: "KI-Call-Notizen", desc: "Automatische Zusammenfassung verwendet Branche & Produkte." },
];

function OrganizationProfilePage() {
  const { membership, loading } = useAuth();
  const orgId = membership?.organization_id ?? null;
  const isSuperAdmin = membership?.role_name === "Super Admin";

  if (loading) return null;
  if (!isSuperAdmin) {
    return (
      <Card className="p-6 max-w-xl">
        <div className="flex items-center gap-2 mb-2 font-medium"><Lock className="h-4 w-4" /> Nur für Super Admins</div>
        <p className="text-sm text-muted-foreground">
          Das Organisations-Profil bestimmt Branche, Hauptthema, Tonalität und welche KI-Funktionen das Profil mitnutzen.
          Nur Super Admins der Organisation dürfen es einsehen und ändern.
        </p>
      </Card>
    );
  }
  if (!orgId) return null;
  return <OrgProfileEditor orgId={orgId} />;
}

function OrgProfileEditor({ orgId }: { orgId: string }) {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery<OrgProfile>({
    queryKey: ["org-profile", orgId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("organizations")
        .select("id, name, primary_color, secondary_color, industry, main_topic, products, target_audience, tone_profile, sender_email, domain, ai_feature_flags, onboarding_completed_at")
        .eq("id", orgId)
        .single();
      if (error) throw error;
      const r = data as any;
      return {
        ...r,
        products: Array.isArray(r.products) ? r.products : [],
        tone_profile: { tone: "", do: [], dont: [], examples: "", ...(r.tone_profile ?? {}) },
        ai_feature_flags: { smart_paste: true, script_suggestor: true, coaching: true, call_notes: true, ...(r.ai_feature_flags ?? {}) },
      } as OrgProfile;
    },
  });

  const [form, setForm] = useState<OrgProfile | null>(null);
  useEffect(() => { if (data) setForm(data); }, [data?.id]);

  const isOnboarded = !!data?.onboarding_completed_at;
  const [wizardOpen, setWizardOpen] = useState(false);
  useEffect(() => { if (data && !data.onboarding_completed_at) setWizardOpen(true); }, [data?.id]);

  const save = useMutation({
    mutationFn: async (patch: Partial<OrgProfile> & { mark_onboarded?: boolean }) => {
      const update: Record<string, any> = {
        industry: patch.industry,
        main_topic: patch.main_topic,
        products: patch.products,
        target_audience: patch.target_audience,
        tone_profile: patch.tone_profile,
        sender_email: patch.sender_email,
        domain: patch.domain,
        ai_feature_flags: patch.ai_feature_flags,
        primary_color: patch.primary_color,
        secondary_color: patch.secondary_color,
      };
      if (patch.mark_onboarded) update.onboarding_completed_at = new Date().toISOString();
      // entferne undefined
      Object.keys(update).forEach((k) => update[k] === undefined && delete update[k]);
      const { error } = await supabase.from("organizations").update(update as any).eq("id", orgId);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Organisations-Profil gespeichert");
      qc.invalidateQueries({ queryKey: ["org-profile", orgId] });
    },
    onError: (e: any) => toast.error(e.message ?? "Speichern fehlgeschlagen"),
  });

  if (isLoading || !form) return <div className="text-sm text-muted-foreground">Lade …</div>;

  const updateForm = <K extends keyof OrgProfile>(k: K, v: OrgProfile[K]) =>
    setForm((f) => (f ? { ...f, [k]: v } : f));
  const updateTone = <K extends keyof ToneProfile>(k: K, v: ToneProfile[K]) =>
    setForm((f) => (f ? { ...f, tone_profile: { ...f.tone_profile, [k]: v } } : f));
  const updateFlag = (k: keyof AiFlags, v: boolean) =>
    setForm((f) => (f ? { ...f, ai_feature_flags: { ...f.ai_feature_flags, [k]: v } } : f));

  const handleSave = (markOnboarded = false) => save.mutate({ ...form, mark_onboarded: markOnboarded });

  return (
    <div className="space-y-5 max-w-4xl">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h1 className="font-serif text-2xl flex items-center gap-2">
            <Building2 className="h-5 w-5" /> Organisations-Profil
          </h1>
          <p className="text-sm text-muted-foreground mt-1 max-w-2xl">
            Zentrale Justierung deiner Organisation: Branche, Hauptthema, Produkte, Tonalität und Absender.
            Diese Angaben können je KI-Funktion (Smart-Paste, Skript-Vorschläge, Coaching, Call-Notizen) zugeschaltet
            werden und prägen dann die Ausgaben.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="outline" className="gap-1"><ShieldCheck className="h-3 w-3" /> Super Admin</Badge>
          {isOnboarded ? (
            <Badge variant="secondary">Onboarding abgeschlossen</Badge>
          ) : (
            <Badge className="bg-amber-500">Onboarding offen</Badge>
          )}
          <Button size="sm" variant="outline" onClick={() => setWizardOpen(true)}>
            <Sparkles className="h-3.5 w-3.5 mr-1" />Wizard starten
          </Button>
        </div>
      </div>

      {/* Stammdaten */}
      <Card className="p-4 sm:p-5 space-y-3">
        <h2 className="font-medium text-sm">Profil & Branding</h2>
        <div className="grid sm:grid-cols-2 gap-3">
          <Field label="Branche" hint="z. B. Rechtsdienstleistung, Unternehmensberatung, Coaching">
            <Input value={form.industry ?? ""} onChange={(e) => updateForm("industry", e.target.value)} />
          </Field>
          <Field label="Hauptthema / Use-Case" hint="z. B. EU-Insolvenz, Restschuldbefreiung, Fördermittel">
            <Input value={form.main_topic ?? ""} onChange={(e) => updateForm("main_topic", e.target.value)} />
          </Field>
          <Field label="Zielgruppe" hint="Kurz beschreiben — wer wird angerufen?">
            <Input value={form.target_audience ?? ""} onChange={(e) => updateForm("target_audience", e.target.value)} />
          </Field>
          <Field label="Produkte / Leistungen" hint="Komma-getrennt">
            <Input
              value={form.products.join(", ")}
              onChange={(e) => updateForm("products", e.target.value.split(",").map((t) => t.trim()).filter(Boolean))}
            />
          </Field>
          <Field label="Absender-E-Mail">
            <Input type="email" value={form.sender_email ?? ""} onChange={(e) => updateForm("sender_email", e.target.value)} placeholder="kontakt@example.de" />
          </Field>
          <Field label="Domain">
            <Input value={form.domain ?? ""} onChange={(e) => updateForm("domain", e.target.value)} placeholder="example.de" />
          </Field>
          <Field label="Markenfarbe (Primär)">
            <div className="flex gap-2 items-center">
              <input
                type="color"
                value={form.primary_color ?? "#0F2A47"}
                onChange={(e) => updateForm("primary_color", e.target.value)}
                className="h-9 w-14 rounded border"
              />
              <Input value={form.primary_color ?? ""} onChange={(e) => updateForm("primary_color", e.target.value)} />
            </div>
          </Field>
          <Field label="Akzentfarbe (Sekundär)">
            <div className="flex gap-2 items-center">
              <input
                type="color"
                value={form.secondary_color ?? "#B91C1C"}
                onChange={(e) => updateForm("secondary_color", e.target.value)}
                className="h-9 w-14 rounded border"
              />
              <Input value={form.secondary_color ?? ""} onChange={(e) => updateForm("secondary_color", e.target.value)} />
            </div>
          </Field>
        </div>
      </Card>

      {/* Tonalität */}
      <Card className="p-4 sm:p-5 space-y-3">
        <h2 className="font-medium text-sm">Tonalität & Sprache</h2>
        <p className="text-xs text-muted-foreground">
          Diese Angaben werden den ausgewählten KI-Funktionen als System-Kontext mitgegeben.
        </p>
        <Field label="Grund-Tonalität" hint="z. B. seriös-empathisch, klar & direkt, beratend">
          <Input value={form.tone_profile.tone} onChange={(e) => updateTone("tone", e.target.value)} />
        </Field>
        <div className="grid sm:grid-cols-2 gap-3">
          <Field label="Do (eine Regel pro Zeile)">
            <Textarea
              rows={5}
              value={form.tone_profile.do.join("\n")}
              onChange={(e) => updateTone("do", e.target.value.split("\n").map((t) => t.trim()).filter(Boolean))}
              placeholder={"Konkrete Beispiele nennen\nFragen offen stellen\nFachbegriffe erklären"}
            />
          </Field>
          <Field label="Don't (eine Regel pro Zeile)">
            <Textarea
              rows={5}
              value={form.tone_profile.dont.join("\n")}
              onChange={(e) => updateTone("dont", e.target.value.split("\n").map((t) => t.trim()).filter(Boolean))}
              placeholder={"Keine Heilsversprechen\nKein Druckverkauf\nKeine juristischen Garantien"}
            />
          </Field>
        </div>
        <Field label="Beispiel-Formulierungen (frei)">
          <Textarea rows={4} value={form.tone_profile.examples} onChange={(e) => updateTone("examples", e.target.value)} />
        </Field>
      </Card>

      {/* KI-Schalter */}
      <Card className="p-4 sm:p-5 space-y-3">
        <h2 className="font-medium text-sm">KI-Funktionen — Profil aktivieren</h2>
        <p className="text-xs text-muted-foreground">
          Lege je Funktion fest, ob das Org-Profil als Kontext mitgegeben wird. So kannst du gezielt nachsteuern.
        </p>
        <ul className="space-y-2">
          {FLAG_LABELS.map((f) => (
            <li key={f.key} className="flex items-start justify-between gap-3 border rounded-md p-3">
              <div className="min-w-0">
                <div className="text-sm font-medium">{f.label}</div>
                <p className="text-xs text-muted-foreground">{f.desc}</p>
              </div>
              <Switch checked={form.ai_feature_flags[f.key]} onCheckedChange={(v) => updateFlag(f.key, v)} />
            </li>
          ))}
        </ul>
      </Card>

      <OrgSmtpFallbackCard />

      <DemoResetCard orgId={orgId} />

      <div className="flex justify-end gap-2 sticky bottom-0 bg-background/95 backdrop-blur py-3 border-t">
        <Button onClick={() => handleSave(false)} disabled={save.isPending}>
          <Save className="h-3.5 w-3.5 mr-1" />Profil speichern
        </Button>
      </div>
      {wizardOpen && (
        <OnboardingWizard
          form={form}
          setForm={setForm}
          updateForm={updateForm}
          updateTone={updateTone}
          onClose={() => setWizardOpen(false)}
          onFinish={() => { handleSave(true); setWizardOpen(false); }}
          isPending={save.isPending}
        />
      )}
    </div>
  );
}

function DemoResetCard({ orgId }: { orgId: string }) {
  const reset = useServerFn(resetDemoEnvironment);
  const [open, setOpen] = useState(false);
  const mutation = useMutation({
    mutationFn: () => reset({ data: { organizationId: orgId } }),
    onSuccess: (r) => {
      toast.success(
        `Demo-Umgebung zurückgesetzt — ${r.demo_users} Demo-User · ${r.tours_reset} Touren · ${r.notes_deleted} Notizen · ${r.tasks_deleted} Aufgaben · ${r.feedback_deleted} Feedback`,
      );
      setOpen(false);
    },
    onError: (e: any) => toast.error(e?.message ?? "Reset fehlgeschlagen"),
  });

  return (
    <Card className="p-4 sm:p-5 space-y-3 border-amber-300/60 bg-amber-50/40">
      <div className="flex items-start gap-3">
        <div className="h-9 w-9 rounded-md bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
          <RefreshCw className="h-4 w-4" />
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="font-medium text-sm">Demo-Umgebung zurücksetzen</h2>
          <p className="text-xs text-muted-foreground mt-1">
            Setzt den Tour-Fortschritt aller Demo-User dieser Organisation auf
            den Anfang zurück und entfernt von Demo-Usern erzeugte Notizen,
            Aufgaben und Feedback. Echte Vertriebsdaten bleiben unberührt.
            Der Vorgang wird im Audit-Log protokolliert.
          </p>
        </div>
        <AlertDialog open={open} onOpenChange={setOpen}>
          <AlertDialogTrigger asChild>
            <Button size="sm" variant="outline" className="border-amber-400 text-amber-800">
              <RefreshCw className="h-3.5 w-3.5 mr-1.5" /> Zurücksetzen
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Demo-Umgebung wirklich zurücksetzen?</AlertDialogTitle>
              <AlertDialogDescription>
                Alle Demo-User dieser Organisation starten die Tour von vorn.
                Notizen, Aufgaben und Feedback, die von Demo-Usern erzeugt
                wurden, werden gelöscht. Diese Aktion kann nicht rückgängig
                gemacht werden.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Abbrechen</AlertDialogCancel>
              <AlertDialogAction
                onClick={(e) => { e.preventDefault(); mutation.mutate(); }}
                disabled={mutation.isPending}
              >
                {mutation.isPending ? "Wird zurückgesetzt …" : "Ja, zurücksetzen"}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </Card>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <Label className="text-xs">{label}</Label>
      {children}
      {hint && <p className="text-[10px] text-muted-foreground">{hint}</p>}
    </div>
  );
}

function OnboardingWizard({
  form, updateForm, updateTone, onClose, onFinish, isPending,
}: {
  form: OrgProfile;
  setForm: (f: OrgProfile) => void;
  updateForm: <K extends keyof OrgProfile>(k: K, v: OrgProfile[K]) => void;
  updateTone: <K extends keyof ToneProfile>(k: K, v: ToneProfile[K]) => void;
  onClose: () => void;
  onFinish: () => void;
  isPending: boolean;
}) {
  const steps = useMemo(() => ["Branche", "Tonalität", "Marke & Absender", "Bestätigen"], []);
  const [step, setStep] = useState(0);
  const last = step === steps.length - 1;

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4" onClick={onClose}>
      <Card className="w-full max-w-2xl p-5 space-y-4" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-primary" />
            <h2 className="font-serif text-lg">Organisations-Setup</h2>
          </div>
          <div className="flex gap-1">
            {steps.map((s, i) => (
              <span key={s} className={`text-[10px] px-2 py-0.5 rounded-full ${i === step ? "bg-primary text-primary-foreground" : i < step ? "bg-emerald-500/20 text-emerald-700" : "bg-muted text-muted-foreground"}`}>
                {s}
              </span>
            ))}
          </div>
        </div>

        {step === 0 && (
          <div className="space-y-3">
            <Field label="Branche" hint="z. B. Rechtsdienstleistung, Unternehmensberatung, Coaching">
              <Input autoFocus value={form.industry ?? ""} onChange={(e) => updateForm("industry", e.target.value)} />
            </Field>
            <Field label="Hauptthema / Use-Case" hint="Was ist der zentrale Anlass eurer Calls? z. B. EU-Insolvenz">
              <Input value={form.main_topic ?? ""} onChange={(e) => updateForm("main_topic", e.target.value)} />
            </Field>
            <Field label="Produkte / Leistungen" hint="Komma-getrennt">
              <Input
                value={form.products.join(", ")}
                onChange={(e) => updateForm("products", e.target.value.split(",").map((t) => t.trim()).filter(Boolean))}
              />
            </Field>
            <Field label="Zielgruppe">
              <Input value={form.target_audience ?? ""} onChange={(e) => updateForm("target_audience", e.target.value)} placeholder="z. B. Privatpersonen mit Schulden zwischen 10–80 Tsd. €" />
            </Field>
          </div>
        )}

        {step === 1 && (
          <div className="space-y-3">
            <Field label="Grund-Tonalität">
              <Input autoFocus value={form.tone_profile.tone} onChange={(e) => updateTone("tone", e.target.value)} placeholder="seriös-empathisch, klar & lösungsorientiert" />
            </Field>
            <Field label="Do (eine Regel pro Zeile)">
              <Textarea rows={4} value={form.tone_profile.do.join("\n")} onChange={(e) => updateTone("do", e.target.value.split("\n").map((t) => t.trim()).filter(Boolean))} />
            </Field>
            <Field label="Don't (eine Regel pro Zeile)">
              <Textarea rows={4} value={form.tone_profile.dont.join("\n")} onChange={(e) => updateTone("dont", e.target.value.split("\n").map((t) => t.trim()).filter(Boolean))} />
            </Field>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-3">
            <Field label="Absender-E-Mail">
              <Input autoFocus type="email" value={form.sender_email ?? ""} onChange={(e) => updateForm("sender_email", e.target.value)} placeholder="kontakt@example.de" />
            </Field>
            <Field label="Domain">
              <Input value={form.domain ?? ""} onChange={(e) => updateForm("domain", e.target.value)} placeholder="example.de" />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Markenfarbe (Primär)">
                <div className="flex gap-2 items-center">
                  <input type="color" value={form.primary_color ?? "#0F2A47"} onChange={(e) => updateForm("primary_color", e.target.value)} className="h-9 w-14 rounded border" />
                  <Input value={form.primary_color ?? ""} onChange={(e) => updateForm("primary_color", e.target.value)} />
                </div>
              </Field>
              <Field label="Akzentfarbe">
                <div className="flex gap-2 items-center">
                  <input type="color" value={form.secondary_color ?? "#B91C1C"} onChange={(e) => updateForm("secondary_color", e.target.value)} className="h-9 w-14 rounded border" />
                  <Input value={form.secondary_color ?? ""} onChange={(e) => updateForm("secondary_color", e.target.value)} />
                </div>
              </Field>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-2 text-sm">
            <p>Bitte prüfe die Angaben:</p>
            <ul className="text-xs space-y-1 bg-muted/30 rounded p-3">
              <li><strong>Branche:</strong> {form.industry || <em className="text-muted-foreground">—</em>}</li>
              <li><strong>Hauptthema:</strong> {form.main_topic || <em className="text-muted-foreground">—</em>}</li>
              <li><strong>Produkte:</strong> {form.products.join(", ") || <em className="text-muted-foreground">—</em>}</li>
              <li><strong>Zielgruppe:</strong> {form.target_audience || <em className="text-muted-foreground">—</em>}</li>
              <li><strong>Tonalität:</strong> {form.tone_profile.tone || <em className="text-muted-foreground">—</em>}</li>
              <li><strong>Absender:</strong> {form.sender_email || <em className="text-muted-foreground">—</em>} · {form.domain || <em className="text-muted-foreground">—</em>}</li>
            </ul>
            <p className="text-xs text-muted-foreground">
              Du kannst alles jederzeit auf dieser Seite nachjustieren — auch die KI-Schalter pro Funktion.
            </p>
          </div>
        )}

        <div className="flex justify-between pt-3 border-t">
          <Button variant="ghost" disabled={step === 0} onClick={() => setStep((s) => s - 1)}>
            <ArrowLeft className="h-3.5 w-3.5 mr-1" />Zurück
          </Button>
          {!last ? (
            <Button onClick={() => setStep((s) => s + 1)}>
              Weiter <ArrowRight className="h-3.5 w-3.5 ml-1" />
            </Button>
          ) : (
            <Button onClick={onFinish} disabled={isPending}>
              <Check className="h-3.5 w-3.5 mr-1" />Onboarding abschließen
            </Button>
          )}
        </div>
      </Card>
    </div>
  );
}
