// MFA-Step-up-Seite. Wird vom serverseitigen AAL2-Gate (aal2-guard.ts)
// aufgerufen, wenn ein Nutzer mit verifiziertem TOTP-Faktor eine
// AAL1-Session hat und eine privilegierte Server-Fn aufruft.
import { createFileRoute, useNavigate, useRouter } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { supabase } from "@/integrations/supabase/client";

function sanitizeRedirect(raw: string | undefined): string {
  if (!raw) return "/";
  // Nur app-interne Pfade erlauben (kein //, kein externes Ziel).
  if (!raw.startsWith("/") || raw.startsWith("//")) return "/";
  return raw;
}

export const Route = createFileRoute("/auth/mfa-challenge")({
  validateSearch: (search: Record<string, unknown>) => ({
    redirect: typeof search.redirect === "string" ? search.redirect : "/",
  }),
  component: MfaChallengePage,
});

function MfaChallengePage() {
  const search = Route.useSearch();
  const router = useRouter();
  const navigate = useNavigate();
  const redirectTo = sanitizeRedirect(search.redirect);

  const [factorId, setFactorId] = useState<string | null>(null);
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data: factors, error: fErr } = await supabase.auth.mfa.listFactors();
      if (cancelled) return;
      if (fErr) { setErr(fErr.message); return; }
      const verified = factors?.totp?.find((f) => f.status === "verified");
      if (!verified) {
        // Kein Faktor enrollt → MFA-Gate kann hier nicht greifen, zurück.
        navigate({ to: redirectTo as "/", replace: true });
        return;
      }
      const { data: ch, error: cErr } = await supabase.auth.mfa.challenge({ factorId: verified.id });
      if (cancelled) return;
      if (cErr || !ch) { setErr(cErr?.message ?? "MFA-Challenge fehlgeschlagen"); return; }
      setFactorId(verified.id);
      setChallengeId(ch.id);
    })();
    return () => { cancelled = true; };
  }, [navigate, redirectTo]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!factorId || !challengeId) return;
    setBusy(true); setErr(null);
    const { error } = await supabase.auth.mfa.verify({
      factorId, challengeId, code: code.trim(),
    });
    setBusy(false);
    if (error) { setErr(error.message); return; }
    await router.invalidate();
    window.location.assign(redirectTo);
  };

  return (
    <div className="min-h-dvh grid place-items-center bg-background p-6">
      <form onSubmit={submit} className="w-full max-w-sm space-y-4 rounded-2xl border border-border bg-card p-6 shadow-sm">
        <div className="space-y-1">
          <h1 className="text-xl font-semibold text-foreground">Zwei-Faktor-Bestätigung</h1>
          <p className="text-sm text-muted-foreground">
            Für diese Aktion ist eine MFA-Step-up-Bestätigung erforderlich. Bitte den
            6-stelligen Code aus der Authenticator-App eingeben.
          </p>
        </div>
        <input
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
          className="w-full rounded-lg border border-input bg-background px-3 py-2 text-center text-lg tracking-[0.4em] text-foreground"
          placeholder="123456"
          autoFocus
        />
        {err && <div className="text-sm text-destructive">{err}</div>}
        <button
          type="submit"
          disabled={busy || code.length !== 6 || !challengeId}
          className="w-full rounded-lg bg-primary px-4 py-2 text-primary-foreground disabled:opacity-50"
        >
          {busy ? "Bestätige…" : "Bestätigen"}
        </button>
      </form>
    </div>
  );
}
