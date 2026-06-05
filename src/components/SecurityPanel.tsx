import { useEffect, useState } from "react";
import DOMPurify from "dompurify";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { ShieldCheck, ShieldAlert, Trash2, Fingerprint } from "lucide-react";


type Factor = { id: string; friendly_name: string | null; status: string; factor_type: string };

export function SecurityPanel() {
  const { user } = useAuth();
  const [factors, setFactors] = useState<Factor[]>([]);
  const [loading, setLoading] = useState(true);
  const [enrolling, setEnrolling] = useState(false);
  const [pending, setPending] = useState<{ factorId: string; qr: string; secret: string; uri: string } | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);

  const reload = async () => {
    setLoading(true);
    const { data, error } = await supabase.auth.mfa.listFactors();
    if (error) toast.error(error.message);
    setFactors([...(data?.totp ?? [])] as Factor[]);
    setLoading(false);
  };
  useEffect(() => { reload(); }, []);

  const cleanupUnverified = async (keepId?: string) => {
    const { data } = await supabase.auth.mfa.listFactors();
    const stale = (data?.totp ?? []).filter((f) => f.status !== "verified" && f.id !== keepId);
    for (const f of stale) {
      await supabase.auth.mfa.unenroll({ factorId: f.id });
    }
  };

  const startEnroll = async () => {
    setEnrolling(true);
    // Remove any half-finished factors so the user does not end up with
    // duplicate entries in their authenticator app on retry.
    await cleanupUnverified();
    const { data, error } = await supabase.auth.mfa.enroll({
      factorType: "totp",
      friendlyName: `Anwalt (${new Date().toLocaleDateString("de-DE")})`,
    });
    setEnrolling(false);
    if (error) { toast.error(error.message); return; }
    setPending({ factorId: data.id, qr: data.totp.qr_code, secret: data.totp.secret, uri: data.totp.uri });
  };

  const cancelEnroll = async () => {
    if (pending) {
      await supabase.auth.mfa.unenroll({ factorId: pending.factorId }).catch(() => {});
    }
    setPending(null); setCode("");
    await reload();
  };

  const verifyEnroll = async () => {
    if (!pending) return;
    setBusy(true);
    const { data: chal, error: cErr } = await supabase.auth.mfa.challenge({ factorId: pending.factorId });
    if (cErr || !chal) { setBusy(false); toast.error(cErr?.message ?? "Challenge fehlgeschlagen"); return; }
    const { error } = await supabase.auth.mfa.verify({
      factorId: pending.factorId, challengeId: chal.id, code: code.trim(),
    });
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    // Drop any other unverified factors that may have piled up from earlier attempts.
    await cleanupUnverified(pending.factorId);
    toast.success("2FA aktiviert");
    setPending(null); setCode("");
    await reload();
  };

  const remove = async (factorId: string) => {
    const { error } = await supabase.auth.mfa.unenroll({ factorId });
    if (error) toast.error(error.message);
    else { toast.success("Faktor entfernt"); await reload(); }
  };

  const verified = factors.filter((f) => f.status === "verified");

  return (
    <Card className="p-5 space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-medium flex items-center gap-2">
            {verified.length ? <ShieldCheck className="h-5 w-5 text-emerald-600" /> : <ShieldAlert className="h-5 w-5 text-amber-600" />}
            Zwei-Faktor-Authentifizierung (TOTP)
          </h2>
          <p className="text-sm text-muted-foreground mt-1">
            Schütze dein Konto {user?.email} mit einem zusätzlichen 6-stelligen Code aus deiner Authenticator-App
            (Google Authenticator, 1Password, Authy …).
          </p>
        </div>
        <Badge variant={verified.length ? "default" : "secondary"}>
          {verified.length ? "Aktiv" : "Inaktiv"}
        </Badge>
      </div>

      {loading ? (
        <p className="text-sm text-muted-foreground">Lädt …</p>
      ) : factors.length === 0 ? (
        <p className="text-sm text-muted-foreground">Noch kein Faktor eingerichtet.</p>
      ) : (
        <ul className="divide-y border rounded-md">
          {factors.map((f) => (
            <li key={f.id} className="flex items-center justify-between p-3 text-sm">
              <div>
                <div className="font-medium">{f.friendly_name ?? "TOTP"}</div>
                <div className="text-xs text-muted-foreground">
                  {f.factor_type.toUpperCase()} · Status: {f.status}
                </div>
              </div>
              <Button variant="ghost" size="sm" onClick={() => remove(f.id)}>
                <Trash2 className="h-4 w-4" />
              </Button>
            </li>
          ))}
        </ul>
      )}

      {!pending ? (
        <Button onClick={startEnroll} disabled={enrolling}>
          {enrolling ? "Initialisiere …" : "Neuen Faktor hinzufügen"}
        </Button>
      ) : (
        <div className="space-y-3 border rounded-md p-4 bg-muted/20">
          <p className="text-sm">
            Scanne den QR-Code mit deiner Authenticator-App und gib den 6-stelligen Code ein.
          </p>
          <div
            className="bg-white p-3 rounded-md inline-block border"
            dangerouslySetInnerHTML={{
              __html: DOMPurify.sanitize(pending.qr, {
                USE_PROFILES: { svg: true, svgFilters: true },
              }),
            }}
          />

          <p className="text-xs text-muted-foreground break-all">
            Manuelles Secret: <code className="font-mono">{pending.secret}</code>
          </p>
          <div className="flex gap-2 items-end">
            <div className="flex-1">
              <Label>6-stelliger Code</Label>
              <Input value={code} onChange={(e) => setCode(e.target.value)} maxLength={6} inputMode="numeric" />
            </div>
            <Button onClick={verifyEnroll} disabled={busy || code.length < 6}>
              {busy ? "Prüfe …" : "Bestätigen"}
            </Button>
            <Button variant="ghost" onClick={cancelEnroll}>Abbrechen</Button>
          </div>
        </div>
      )}

      {/* Passkey-Vorschau */}
      <div className="border-t pt-4 mt-2">
        <div className="flex items-start gap-3">
          <Fingerprint className="h-5 w-5 text-muted-foreground mt-0.5" />
          <div>
            <h3 className="text-sm font-medium">Passkeys (WebAuthn)</h3>
            <p className="text-xs text-muted-foreground mt-0.5 max-w-md">
              Biometrische Anmeldung via Fingerabdruck oder Face ID folgt, sobald Lovable Cloud Passkeys nativ unterstützt.
              Bis dahin bleibt TOTP der einzige zweite Faktor.
            </p>
          </div>
          <Badge variant="outline" className="text-xs">Demnächst</Badge>
        </div>
      </div>
    </Card>
  );
}
