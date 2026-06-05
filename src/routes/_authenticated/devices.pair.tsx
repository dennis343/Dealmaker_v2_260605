import { createFileRoute, useNavigate, useSearch, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { useAuth } from "@/lib/auth";
import { useQueryClient } from "@tanstack/react-query";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { redeemPairingToken } from "@/lib/devices.functions";
import { toast } from "sonner";
import { Logo } from "@/components/Logo";
import { Smartphone, AlertCircle } from "lucide-react";

export const Route = createFileRoute("/_authenticated/devices/pair")({
  component: PairPage,
  validateSearch: (s) => z.object({ token: z.string().optional() }).parse(s),
  head: () => ({ meta: [{ title: "Gerät koppeln" }] }),
});

function detectPlatform(): string {
  const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
  if (/iPhone|iPad|iPod/i.test(ua)) return "iOS";
  if (/Android/i.test(ua)) return "Android";
  if (/Mac/i.test(ua)) return "macOS";
  if (/Windows/i.test(ua)) return "Windows";
  return "Web";
}

function suggestName(): string {
  const p = detectPlatform();
  return `${p}-Gerät`;
}

function PairPage() {
  const { user } = useAuth();
  const { token } = useSearch({ from: "/_authenticated/devices/pair" });
  const navigate = useNavigate();
  const qc = useQueryClient();
  const redeem = useServerFn(redeemPairingToken);

  const [name, setName] = useState(suggestName());
  const [phone, setPhone] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) {
      const message = "Der Kopplungslink ist ungültig oder unvollständig.";
      setSubmitError(message);
      toast.error(message);
    }
  }, [token]);
  useEffect(() => {
    if (!user || !token || done || submitting) return;
    void submit();
  }, [user, token]);

  const submit = async () => {
    if (!token) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      await redeem({ data: {
        token,
        deviceName: name.trim() || suggestName(),
        platform: detectPlatform(),
        userAgent: navigator.userAgent.slice(0, 400),
        phoneNumber: phone.trim() || undefined,
      }});
      setDone(true);
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["user-devices", "self"] }),
        qc.invalidateQueries({ queryKey: ["members"] }),
      ]);
      toast.success("Gerät erfolgreich gekoppelt");
      setTimeout(() => navigate({ to: "/profile", search: { tab: "geraete" } }), 1200);
    } catch (e: any) {
      const message = e?.message ?? "Die Gerätekopplung ist serverseitig fehlgeschlagen.";
      setSubmitError(message);
      toast.error(message);
    } finally { setSubmitting(false); }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-background">
      <Card className="w-full max-w-md p-6 space-y-5">
        <div className="text-center space-y-2">
          <Logo />
          <Smartphone className="h-10 w-10 mx-auto text-primary" />
          <h1 className="font-serif text-2xl">Gerät koppeln</h1>
          <p className="text-xs text-muted-foreground">Eingeloggt als {user?.email}</p>
        </div>

        {done ? (
          <p className="text-center text-sm text-muted-foreground">
            Gerät verknüpft. Du wirst weitergeleitet …
          </p>
        ) : (
          <>
            {submitError && (
              <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertTitle>Kopplung nicht möglich</AlertTitle>
                <AlertDescription>{submitError}</AlertDescription>
              </Alert>
            )}
            <div>
              <Label htmlFor="dn">Gerätename</Label>
              <Input id="dn" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
            </div>
            <div>
              <Label htmlFor="dp">Telefonnummer (optional)</Label>
              <Input id="dp" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+49 …" maxLength={40} />
              <p className="text-[11px] text-muted-foreground mt-1">
                Wird verwendet, damit Anruf-Pushes / Twilio-Brücke dieses Gerät erreichen können.
              </p>
            </div>
            <Button onClick={submit} disabled={!token || submitting} className="w-full">
              {submitting ? "Koppele …" : "Jetzt koppeln"}
            </Button>
            <Link to="/" className="block text-center text-xs text-muted-foreground hover:underline">
              Abbrechen
            </Link>
          </>
        )}
      </Card>
    </div>
  );
}
