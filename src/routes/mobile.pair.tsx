import { createFileRoute, Link, useSearch } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { completeDevicePairingPublic } from "@/lib/mobile-device-pairing.functions";
import { CheckCircle2, Smartphone, AlertCircle } from "lucide-react";

export const Route = createFileRoute("/mobile/pair")({
  validateSearch: (s) => z.object({ token: z.string().optional() }).parse(s),
  component: MobilePairPage,
  head: () => ({ meta: [{ title: "Gerät koppeln" }] }),
});

function detectPlatform(): string {
  const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
  if (/iPhone|iPad|iPod/i.test(ua)) return "ios";
  if (/Android/i.test(ua)) return "android";
  if (/Mac/i.test(ua)) return "macos";
  if (/Windows/i.test(ua)) return "windows";
  return "web";
}

function defaultDeviceName() {
  const platform = detectPlatform();
  if (platform === "ios") return "iPhone";
  if (platform === "android") return "Android Smartphone";
  return "Mobiles Gerät";
}

function deviceIdentifier() {
  if (typeof navigator === "undefined") return "server";
  return `${detectPlatform()}::${navigator.userAgent.slice(0, 160)}::${screen.width}x${screen.height}`;
}

function MobilePairPage() {
  const { token } = useSearch({ from: "/mobile/pair" });
  const complete = useServerFn(completeDevicePairingPublic);
  const [deviceName, setDeviceName] = useState(defaultDeviceName());
  const platform = useMemo(() => detectPlatform(), []);

  const pairM = useMutation({
    mutationFn: async () => {
      if (!token) throw new Error("Der Kopplungslink ist unvollständig.");
      return complete({
        data: {
          token,
          deviceName: deviceName.trim() || defaultDeviceName(),
          platform,
          deviceIdentifier: deviceIdentifier(),
          notificationPermissionStatus:
            typeof Notification !== "undefined" ? Notification.permission : "unknown",
          userAgent: navigator.userAgent.slice(0, 400),
        },
      });
    },
  });

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4">
      <Card className="w-full max-w-md p-6 space-y-5">
        <div className="text-center space-y-2">
          <Smartphone className="h-10 w-10 mx-auto text-primary" />
          <h1 className="font-serif text-2xl">Gerät koppeln</h1>
          <p className="text-sm text-muted-foreground">Dieses Gerät mit deinem Konto verbinden.</p>
        </div>

        {!token && (
          <Alert variant="destructive">
            <AlertCircle className="h-4 w-4" />
            <AlertTitle>Token fehlt</AlertTitle>
            <AlertDescription>
              Bitte scanne den QR-Code erneut oder öffne den vollständigen Pairing-Link.
            </AlertDescription>
          </Alert>
        )}

        {pairM.isSuccess ? (
          <Alert>
            <CheckCircle2 className="h-4 w-4" />
            <AlertTitle>Gerät gekoppelt</AlertTitle>
            <AlertDescription>
              Du kannst dieses Fenster schließen. Das Gerät erscheint jetzt in der Web-App.
            </AlertDescription>
          </Alert>
        ) : (
          <>
            {pairM.isError && (
              <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertTitle>Kopplung fehlgeschlagen</AlertTitle>
                <AlertDescription>
                  {pairM.error?.message ?? "Dieses Gerät konnte nicht gekoppelt werden."}
                </AlertDescription>
              </Alert>
            )}
            <div className="space-y-2">
              <Label htmlFor="deviceName">Gerätename</Label>
              <Input
                id="deviceName"
                value={deviceName}
                onChange={(e) => setDeviceName(e.target.value)}
                maxLength={100}
              />
              <p className="text-xs text-muted-foreground">Plattform: {platform}</p>
            </div>
            <Button
              className="w-full"
              onClick={() => pairM.mutate()}
              disabled={!token || pairM.isPending}
            >
              {pairM.isPending ? "Kopple …" : "Dieses Gerät koppeln"}
            </Button>
          </>
        )}

        <Link
          to="/login"
          className="block text-center text-xs text-muted-foreground hover:underline"
        >
          Zur Web-App
        </Link>
      </Card>
    </div>
  );
}
