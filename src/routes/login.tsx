import { createFileRoute, useSearch, Link } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { z } from "zod";
import { Logo } from "@/components/Logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable";
import { APP_VERSION } from "@/lib/version";
import { ShieldCheck, KeyRound, Phone, Brain, Target, Sparkles, TrendingUp, Zap, CheckCircle2 } from "lucide-react";

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <div>
      <p className="font-serif text-2xl xl:text-3xl text-[color:var(--kanzlei-gold,oklch(0.78_0.14_85))] leading-none">{value}</p>
      <p className="mt-1 text-[11px] uppercase tracking-wider text-primary-foreground/65">{label}</p>
    </div>
  );
}

export const Route = createFileRoute("/login")({
  validateSearch: (search) => z.object({ redirect: z.string().optional(), reason: z.string().optional() }).parse(search),
  component: Login,
});

function sanitizeRedirect(redirect?: string) {
  if (!redirect || !redirect.startsWith("/") || redirect.startsWith("//")) return "/";
  if (redirect === "/login" || redirect.startsWith("/login?")) return "/";
  return redirect;
}

function Login() {
  const { signIn, user, loading } = useAuth();
  const { redirect, reason } = useSearch({ from: "/login" });
  const redirectTo = sanitizeRedirect(redirect);
  const reasonMessage = reason === "demo-idle"
    ? "Demo-Sitzung wurde wegen Inaktivität beendet. Bitte erneut anmelden."
    : null;
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [mfa, setMfa] = useState<{ factorId: string; challengeId: string } | null>(null);
  const [code, setCode] = useState("");

  useEffect(() => {
    if (!loading && user && !mfa && typeof window !== "undefined") {
      window.location.replace(redirectTo);
    }
  }, [loading, user, mfa, redirectTo]);

  const signInGoogle = async () => {
    setGoogleBusy(true); setErr(null);
    const result: any = await lovable.auth.signInWithOAuth("google", {
      redirect_uri: `${window.location.origin}${redirectTo}`,
    });
    if (result?.redirected) return;
    if (result?.error) {
      setGoogleBusy(false);
      setErr(typeof result.error === "string" ? result.error : result.error?.message ?? "Google-Anmeldung fehlgeschlagen");
      return;
    }
    setGoogleBusy(false);
    window.location.assign(redirectTo);
  };

  if (!loading && user && !mfa) return null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr(null);
    const { error } = await signIn(email, password);
    if (error) { setBusy(false); setErr(error); return; }
    // After signIn, check if MFA is required
    const { data: factors } = await supabase.auth.mfa.listFactors();
    const verified = factors?.totp?.find((f) => f.status === "verified");
    if (verified) {
      const { data: chal, error: cErr } = await supabase.auth.mfa.challenge({ factorId: verified.id });
      if (cErr || !chal) { setBusy(false); setErr(cErr?.message ?? "MFA-Challenge fehlgeschlagen"); return; }
      setMfa({ factorId: verified.id, challengeId: chal.id });
      setBusy(false);
      return;
    }
    setBusy(false);
    window.location.assign(redirectTo);
  };

  const submitMfa = async (e: FormEvent) => {
    e.preventDefault();
    if (!mfa) return;
    setBusy(true); setErr(null);
    const { error } = await supabase.auth.mfa.verify({
      factorId: mfa.factorId, challengeId: mfa.challengeId, code: code.trim(),
    });
    setBusy(false);
    if (error) { setErr(error.message); return; }
    setMfa(null); setCode("");
    window.location.assign(redirectTo);
  };

  return (
    <div className="min-h-dvh grid lg:grid-cols-[1.1fr_1fr]">
      {/* LEFT — Marketing / Pitch */}
      <div className="relative hidden lg:flex flex-col justify-between overflow-hidden bg-gradient-to-br from-[color:var(--kanzlei-navy,oklch(0.22_0.05_250))] via-primary to-primary text-primary-foreground p-10 xl:p-14">
        {/* Atmosphäre */}
        <div aria-hidden className="pointer-events-none absolute -top-32 -right-24 h-[28rem] w-[28rem] rounded-full bg-[color:var(--kanzlei-gold,oklch(0.78_0.14_85))]/20 blur-3xl" />
        <div aria-hidden className="pointer-events-none absolute -bottom-40 -left-24 h-[26rem] w-[26rem] rounded-full bg-[color:var(--kanzlei-red,oklch(0.6_0.2_25))]/25 blur-3xl" />
        <div aria-hidden className="pointer-events-none absolute inset-0 opacity-[0.07] [background-image:linear-gradient(to_right,white_1px,transparent_1px),linear-gradient(to_bottom,white_1px,transparent_1px)] [background-size:42px_42px]" />

        <div className="relative z-10 flex items-center justify-between">
          <Logo variant="light" />
          <span className="text-[10px] uppercase tracking-[0.3em] text-primary-foreground/60 hidden xl:inline">
            Sales OS · v{APP_VERSION}
          </span>
        </div>

        <div className="relative z-10 max-w-xl space-y-8">
          <div className="inline-flex items-center gap-2 rounded-full border border-primary-foreground/20 bg-primary-foreground/5 px-3 py-1 text-[11px] uppercase tracking-[0.22em] text-primary-foreground/80 backdrop-blur">
            <Sparkles className="h-3 w-3 text-[color:var(--kanzlei-gold,oklch(0.78_0.14_85))]" />
            Das CRM, das tatsächlich verkauft
          </div>

          <h1 className="font-serif text-4xl xl:text-5xl 2xl:text-6xl leading-[1.05] tracking-tight">
            Mehr Termine.<br/>
            Bessere Gespräche.<br/>
            <span className="text-[color:var(--kanzlei-gold,oklch(0.78_0.14_85))]">Härtere Abschlüsse.</span>
          </h1>

          <p className="text-base xl:text-lg text-primary-foreground/85 leading-relaxed max-w-lg">
            Power Dialer, KI-Live-Coaching im Call, Sparring gegen virtuelle Einwände und ein Power-Dialer-Cockpit,
            das nie wieder einen Lead verbrennt — alles in <em className="not-italic font-semibold text-primary-foreground">einem</em> Cockpit.
          </p>

          {/* Feature-Bullets */}
          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-xl">
            {[
              { icon: Phone,     title: "Power Dialer",         text: "Smart Dialing mit Outcomes & Nachfass-Logik." },
              { icon: Brain,     title: "Live-KI im Call",      text: "Einwand-Coach & nächste beste Frage in Echtzeit." },
              { icon: Target,    title: "Sparring-Arena",       text: "Realistische Voice-KI für Pitch & Objection-Drill." },
              { icon: TrendingUp,title: "Lead Scoring",         text: "Heiße Leads zuerst — automatisch priorisiert." },
            ].map((f) => (
              <li key={f.title} className="flex gap-3 rounded-xl border border-primary-foreground/10 bg-primary-foreground/5 p-3 backdrop-blur-sm">
                <div className="shrink-0 h-9 w-9 rounded-lg bg-[color:var(--kanzlei-gold,oklch(0.78_0.14_85))]/15 flex items-center justify-center">
                  <f.icon className="h-4.5 w-4.5 text-[color:var(--kanzlei-gold,oklch(0.78_0.14_85))]" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-primary-foreground">{f.title}</p>
                  <p className="text-xs text-primary-foreground/70 leading-snug">{f.text}</p>
                </div>
              </li>
            ))}
          </ul>

          {/* Proof-Strip */}
          <div className="grid grid-cols-3 gap-4 pt-2 border-t border-primary-foreground/10">
            <Stat value="+38%" label="Termin­quote" />
            <Stat value="2,4×" label="Calls / Tag" />
            <Stat value="< 24h" label="Lead-Reaktion" />
          </div>
        </div>

        <div className="relative z-10 flex items-center justify-between text-xs text-primary-foreground/60">
          <div className="flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5" />
            DSGVO · gehostet in der EU
          </div>
          <div className="hidden xl:flex items-center gap-1.5">
            <Zap className="h-3.5 w-3.5 text-[color:var(--kanzlei-gold,oklch(0.78_0.14_85))]" />
            In 5 Minuten startklar
          </div>
        </div>
      </div>
      <div className="flex items-center justify-center p-6 lg:p-10 bg-background pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] pl-[max(1.5rem,env(safe-area-inset-left))] pr-[max(1.5rem,env(safe-area-inset-right))]">
        <div className="w-full max-w-sm">
          <div className="lg:hidden mb-8 space-y-3">
            <Logo />
            <h1 className="font-serif text-2xl leading-tight">Mehr Termine. Bessere Gespräche. <span className="text-primary">Härtere Abschlüsse.</span></h1>
            <p className="text-sm text-muted-foreground">Power Dialer, KI-Live-Coaching, Sparring-Arena & Power Dialer — in einem Cockpit.</p>
          </div>
          <h2 className="font-serif text-2xl text-foreground">Willkommen zurück</h2>
          <p className="mt-1 text-sm text-muted-foreground flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5" /> Sichere Anmeldung · DSGVO-konform
          </p>
          {reasonMessage && (
            <div role="status" className="mt-4 rounded-md border border-amber-300/60 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-700/40 dark:bg-amber-950/30 dark:text-amber-200">
              {reasonMessage}
            </div>
          )}
          {!mfa ? (
            <form onSubmit={submit} className="mt-6 space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="email">E-Mail</Label>
                <Input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="pw">Passwort</Label>
                  <Link to="/forgot-password" className="text-xs text-muted-foreground hover:text-foreground underline">
                    Passwort vergessen?
                  </Link>
                </div>
                <Input id="pw" type="password" required value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
              </div>
              {err && <p className="text-sm text-destructive">{err}</p>}
              <Button type="submit" className="w-full" disabled={busy}>{busy ? "Wird geprüft …" : "Anmelden"}</Button>
              <div className="relative my-2">
                <div className="absolute inset-0 flex items-center"><div className="w-full border-t border-border" /></div>
                <div className="relative flex justify-center text-xs uppercase"><span className="bg-background px-2 text-muted-foreground">oder</span></div>
              </div>
              <Button type="button" variant="outline" className="w-full" disabled={googleBusy} onClick={signInGoogle}>
                <svg className="h-4 w-4 mr-2" viewBox="0 0 24 24"><path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/><path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/><path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/><path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/></svg>
                {googleBusy ? "Weiterleitung …" : "Mit Google anmelden"}
              </Button>
            </form>
          ) : (
            <form onSubmit={submitMfa} className="mt-6 space-y-4">
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <KeyRound className="h-4 w-4" /> Zwei-Faktor-Code aus der Authenticator-App
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="code">6-stelliger Code</Label>
                <Input id="code" inputMode="numeric" maxLength={6} required autoFocus value={code} onChange={(e) => setCode(e.target.value)} />
              </div>
              {err && <p className="text-sm text-destructive">{err}</p>}
              <Button type="submit" className="w-full" disabled={busy || code.length < 6}>{busy ? "Prüfe …" : "Bestätigen"}</Button>
              <Button type="button" variant="ghost" className="w-full" onClick={() => { setMfa(null); setErr(null); supabase.auth.signOut(); }}>
                Abbrechen
              </Button>
            </form>
          )}
          <p className="mt-6 text-xs text-muted-foreground">
            Neu hier? Melde Dich mit Google an — Dein Account landet auf der Warteliste, ein Administrator schaltet Dich anschließend frei.
          </p>
        </div>
      </div>
    </div>
  );
}
