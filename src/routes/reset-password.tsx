import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { Logo } from "@/components/Logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { ShieldAlert } from "lucide-react";

export const Route = createFileRoute("/reset-password")({ component: ResetPassword });

function ResetPassword() {
  const nav = useNavigate();
  const [ready, setReady] = useState(false);
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  // MFA step-up
  const [needsMfa, setNeedsMfa] = useState(false);
  const [mfaFactorId, setMfaFactorId] = useState<string | null>(null);
  const [mfaChallengeId, setMfaChallengeId] = useState<string | null>(null);
  const [mfaCode, setMfaCode] = useState("");
  const [mfaBusy, setMfaBusy] = useState(false);
  const [mfaErr, setMfaErr] = useState<string | null>(null);

  useEffect(() => {
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY") setReady(true);
    });
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) setReady(true);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  const startMfaChallenge = async () => {
    setMfaErr(null);
    const { data: factors, error: fErr } = await supabase.auth.mfa.listFactors();
    if (fErr) { setMfaErr(fErr.message); return false; }
    const totp = (factors?.totp ?? []).find((f) => f.status === "verified");
    if (!totp) {
      setMfaErr("Kein verifizierter 2FA-Faktor gefunden. Bitte wende Dich an einen Administrator.");
      return false;
    }
    const { data: chal, error: cErr } = await supabase.auth.mfa.challenge({ factorId: totp.id });
    if (cErr || !chal) { setMfaErr(cErr?.message ?? "Challenge fehlgeschlagen"); return false; }
    setMfaFactorId(totp.id);
    setMfaChallengeId(chal.id);
    setNeedsMfa(true);
    return true;
  };

  const tryUpdatePassword = async (newPw: string) => {
    const { error } = await supabase.auth.updateUser({ password: newPw });
    if (!error) return { ok: true as const };
    const msg = error.message || "";
    if (/AAL2|MFA|assurance/i.test(msg)) return { ok: false as const, needsMfa: true, message: msg };
    return { ok: false as const, needsMfa: false, message: msg };
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErr(null);
    if (pw.length < 8) { setErr("Mindestens 8 Zeichen erforderlich."); return; }
    if (pw !== pw2) { setErr("Passwörter stimmen nicht überein."); return; }
    setBusy(true);

    // Check current AAL — if user has MFA enrolled, we must step up to AAL2 before updating password.
    const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (aal && aal.nextLevel === "aal2" && aal.currentLevel !== "aal2") {
      setBusy(false);
      await startMfaChallenge();
      return;
    }

    const res = await tryUpdatePassword(pw);
    setBusy(false);
    if (res.ok) {
      setDone(true);
      setTimeout(() => nav({ to: "/login" }), 1500);
      return;
    }
    if (res.needsMfa) { await startMfaChallenge(); return; }
    setErr(res.message);
  };

  const verifyMfaAndUpdate = async (e: FormEvent) => {
    e.preventDefault();
    if (!mfaFactorId || !mfaChallengeId) return;
    setMfaErr(null);
    setMfaBusy(true);
    const { error: vErr } = await supabase.auth.mfa.verify({
      factorId: mfaFactorId,
      challengeId: mfaChallengeId,
      code: mfaCode.trim(),
    });
    if (vErr) {
      setMfaBusy(false);
      setMfaErr(vErr.message);
      // Re-issue a fresh challenge so the user can retry
      const { data: chal } = await supabase.auth.mfa.challenge({ factorId: mfaFactorId });
      if (chal) setMfaChallengeId(chal.id);
      setMfaCode("");
      return;
    }
    const res = await tryUpdatePassword(pw);
    setMfaBusy(false);
    if (res.ok) {
      setDone(true);
      setTimeout(() => nav({ to: "/login" }), 1500);
      return;
    }
    setMfaErr(res.message);
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-6 bg-background">
      <div className="w-full max-w-sm">
        <div className="mb-8"><Logo /></div>
        <h2 className="font-serif text-2xl text-foreground">Neues Passwort setzen</h2>
        {!ready && !done && (
          <p className="mt-4 text-sm text-muted-foreground">
            Recovery-Link wird geprüft … Falls dieser Bildschirm bestehen bleibt, fordere einen{" "}
            <Link to="/forgot-password" className="underline">neuen Link</Link> an.
          </p>
        )}
        {ready && !done && !needsMfa && (
          <form onSubmit={submit} className="mt-6 space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="pw">Neues Passwort</Label>
              <Input id="pw" type="password" required value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pw2">Passwort wiederholen</Label>
              <Input id="pw2" type="password" required value={pw2} onChange={(e) => setPw2(e.target.value)} autoComplete="new-password" />
            </div>
            {err && <p className="text-sm text-destructive">{err}</p>}
            <Button type="submit" className="w-full" disabled={busy}>{busy ? "Wird gespeichert …" : "Passwort speichern"}</Button>
          </form>
        )}
        {ready && !done && needsMfa && (
          <form onSubmit={verifyMfaAndUpdate} className="mt-6 space-y-4">
            <div className="rounded-md border border-border bg-muted/40 p-3 text-sm flex gap-2">
              <ShieldAlert className="h-5 w-5 text-amber-600 shrink-0" />
              <div>
                Für Dein Konto ist Zwei-Faktor-Authentifizierung aktiv. Bitte gib den 6-stelligen Code aus
                Deiner Authenticator-App ein, um das Passwort zu ändern.
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="mfa">6-stelliger Code</Label>
              <Input
                id="mfa"
                value={mfaCode}
                onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                maxLength={6}
                inputMode="numeric"
                autoComplete="one-time-code"
                required
              />
            </div>
            {mfaErr && <p className="text-sm text-destructive">{mfaErr}</p>}
            <Button type="submit" className="w-full" disabled={mfaBusy || mfaCode.length < 6}>
              {mfaBusy ? "Prüfe …" : "Bestätigen & Passwort speichern"}
            </Button>
          </form>
        )}
        {done && (
          <p className="mt-6 text-sm text-foreground">Passwort aktualisiert. Du wirst zur Anmeldung weitergeleitet …</p>
        )}
      </div>
    </div>
  );
}
