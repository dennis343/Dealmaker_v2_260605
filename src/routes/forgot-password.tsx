import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Logo } from "@/components/Logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useServerFn } from "@tanstack/react-start";
import { requestPasswordResetWithAltcha } from "@/lib/password-reset.functions";
import { MailCheck, Loader2, ShieldCheck } from "lucide-react";

export const Route = createFileRoute("/forgot-password")({ component: ForgotPassword });

function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [altchaPayload, setAltchaPayload] = useState<string | null>(null);
  const [altchaState, setAltchaState] = useState<"idle" | "verifying" | "verified" | "error">("idle");
  const widgetRef = useRef<HTMLDivElement>(null);
  const reset = useServerFn(requestPasswordResetWithAltcha);

  // ALTCHA-Widget lazy laden und State-Events abonnieren.
  useEffect(() => {
    let disposed = false;
    import("altcha").catch((e) => console.error("[altcha] widget load failed", e));

    const onStateChange = (event: Event) => {
      if (disposed) return;
      const detail = (event as CustomEvent<{ state?: string; payload?: string }>).detail;
      const state = detail?.state;
      if (state === "verifying") setAltchaState("verifying");
      else if (state === "verified" && detail?.payload) {
        setAltchaPayload(detail.payload);
        setAltchaState("verified");
        setErr(null);
      } else if (state === "error" || state === "expired") {
        setAltchaPayload(null);
        setAltchaState(state === "expired" ? "idle" : "error");
      } else if (state === "unverified") {
        setAltchaPayload(null);
        setAltchaState("idle");
      }
    };

    const root = widgetRef.current;
    root?.addEventListener("statechange", onStateChange);
    root?.addEventListener("verified", onStateChange);
    return () => {
      disposed = true;
      root?.removeEventListener("statechange", onStateChange);
      root?.removeEventListener("verified", onStateChange);
    };
  }, []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr(null);
    if (!altchaPayload) {
      setBusy(false);
      setErr("Bitte warte, bis die automatische Sicherheitsprüfung abgeschlossen ist.");
      return;
    }
    try {
      await reset({ data: { email, altcha: altchaPayload } });
      setSent(true);
    } catch (err: any) {
      setErr(err?.message ?? "Anfrage fehlgeschlagen");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-6 bg-background">
      <div className="w-full max-w-sm">
        <div className="mb-8"><Logo /></div>
        <h2 className="font-serif text-2xl text-foreground">Passwort vergessen</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Wir senden Dir einen Link zum Zurücksetzen Deines Passworts.
        </p>
        {sent ? (
          <div className="mt-6 rounded-md border border-border bg-muted/40 p-4 text-sm flex gap-3">
            <MailCheck className="h-5 w-5 text-primary shrink-0" />
            <div>
              Falls ein Konto mit dieser Adresse existiert, ist eine E-Mail mit Anleitung unterwegs.
              Bitte prüfe auch Deinen Spam-Ordner.
            </div>
          </div>
        ) : (
          <form onSubmit={submit} className="mt-6 space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="email">E-Mail</Label>
              <Input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
            </div>
            <div ref={widgetRef}>
              {/* @ts-expect-error — Custom Element von altcha */}
              <altcha-widget
                challengeurl="/api/public/altcha-challenge"
                auto="onload"
                hidefooter
                hidelogo
              />
              <div className="mt-1.5 text-[11px] text-muted-foreground flex items-center gap-1.5">
                {altchaState === "verifying" && (
                  <><Loader2 className="h-3 w-3 animate-spin" /> Sicherheitsprüfung läuft …</>
                )}
                {altchaState === "verified" && (
                  <><ShieldCheck className="h-3 w-3 text-emerald-600" /> Sicherheitsprüfung abgeschlossen.</>
                )}
                {altchaState === "idle" && "Die Sicherheitsprüfung startet automatisch."}
                {altchaState === "error" && (
                  <span className="text-destructive">Sicherheitsprüfung fehlgeschlagen — bitte Seite neu laden.</span>
                )}
              </div>
            </div>
            {err && <p className="text-sm text-destructive">{err}</p>}
            <Button type="submit" className="w-full" disabled={busy || altchaState !== "verified"}>
              {busy ? "Wird gesendet …" : "Reset-Link senden"}
            </Button>
          </form>
        )}
        <p className="mt-6 text-xs text-muted-foreground">
          <Link to="/login" className="underline hover:text-foreground">Zurück zur Anmeldung</Link>
        </p>
      </div>
    </div>
  );
}
