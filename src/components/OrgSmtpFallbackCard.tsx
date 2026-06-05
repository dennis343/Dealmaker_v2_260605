import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Mail, Info } from "lucide-react";
import { toast } from "sonner";
import {
  getOrgSmtpFallback,
  saveOrgSmtpFallback,
  clearOrgSmtpFallback,
} from "@/lib/org-smtp.functions";

export function OrgSmtpFallbackCard() {
  const get = useServerFn(getOrgSmtpFallback);
  const save = useServerFn(saveOrgSmtpFallback);
  const clear = useServerFn(clearOrgSmtpFallback);
  const qc = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ["org-smtp-fallback"],
    queryFn: () => get({ data: {} as never }),
  });

  const [host, setHost] = useState("");
  const [port, setPort] = useState<string>("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [fromEmail, setFromEmail] = useState("");
  const [useTls, setUseTls] = useState(true);

  useEffect(() => {
    if (data) {
      setHost(data.host ?? "");
      setPort(data.port ? String(data.port) : "");
      setUsername(data.username ?? "");
      setFromEmail(data.from_email ?? "");
      setUseTls(data.use_tls ?? true);
      setPassword("");
    }
  }, [data]);

  const saveM = useMutation({
    mutationFn: () =>
      save({
        data: {
          host: host || null,
          port: port ? Number(port) : null,
          username: username || null,
          password: password || null,
          from_email: fromEmail || null,
          use_tls: useTls,
        },
      }),
    onSuccess: () => {
      toast.success("Org-SMTP-Fallback gespeichert");
      setPassword("");
      qc.invalidateQueries({ queryKey: ["org-smtp-fallback"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const clearM = useMutation({
    mutationFn: () => clear({ data: {} as never }),
    onSuccess: () => {
      toast.success("Org-SMTP-Fallback entfernt");
      qc.invalidateQueries({ queryKey: ["org-smtp-fallback"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const configured = !!data?.host;

  return (
    <Card className="p-6 space-y-4">
      <div className="flex items-start gap-3">
        <Mail className="h-5 w-5 mt-0.5 text-muted-foreground" />
        <div className="flex-1">
          <div className="flex items-center gap-2">
            <h3 className="font-semibold">Organisations-SMTP-Fallback</h3>
            {configured ? (
              <Badge variant="default">Aktiv</Badge>
            ) : (
              <Badge variant="outline">Nicht konfiguriert</Badge>
            )}
          </div>
          <p className="text-sm text-muted-foreground mt-1">
            Wird automatisch verwendet, wenn ein User keinen eigenen Mail-Provider (Google/Microsoft/SMTP)
            verbunden hat. Versand erfolgt über diesen SMTP-Server, aber im Namen (Absender) des jeweiligen Users.
          </p>
        </div>
      </div>

      <Alert>
        <Info className="h-4 w-4" />
        <AlertTitle>Sicherheit</AlertTitle>
        <AlertDescription>
          Das Passwort wird AES-GCM-verschlüsselt gespeichert und ist nur für serverseitigen Versand entschlüsselbar.
        </AlertDescription>
      </Alert>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-2">
          <Label>SMTP-Host</Label>
          <Input
            placeholder="smtp.example.com"
            value={host}
            onChange={(e) => setHost(e.target.value)}
            disabled={isLoading}
          />
        </div>
        <div className="space-y-2">
          <Label>Port</Label>
          <Input
            type="number"
            placeholder="587"
            value={port}
            onChange={(e) => setPort(e.target.value)}
            disabled={isLoading}
          />
        </div>
        <div className="space-y-2">
          <Label>Benutzername</Label>
          <Input
            placeholder="username@example.com"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            disabled={isLoading}
          />
        </div>
        <div className="space-y-2">
          <Label>
            Passwort {data?.has_password && <span className="text-xs text-muted-foreground">(gespeichert — leer lassen, um nicht zu ändern)</span>}
          </Label>
          <Input
            type="password"
            placeholder={data?.has_password ? "••••••••" : "Passwort"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            disabled={isLoading}
          />
        </div>
        <div className="space-y-2 md:col-span-2">
          <Label>Standard-Absender (optional)</Label>
          <Input
            type="email"
            placeholder="noreply@meinefirma.de"
            value={fromEmail}
            onChange={(e) => setFromEmail(e.target.value)}
            disabled={isLoading}
          />
          <p className="text-xs text-muted-foreground">
            Nur als Fallback. Sofern der User eine eigene From-Adresse hat, wird diese genutzt.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <Switch checked={useTls} onCheckedChange={setUseTls} disabled={isLoading} />
          <Label className="cursor-pointer">STARTTLS / SSL</Label>
        </div>
      </div>

      <div className="flex gap-2 justify-end pt-2">
        {configured && (
          <Button
            variant="outline"
            onClick={() => clearM.mutate()}
            disabled={clearM.isPending || isLoading}
          >
            Entfernen
          </Button>
        )}
        <Button onClick={() => saveM.mutate()} disabled={saveM.isPending || isLoading}>
          {saveM.isPending ? "Speichere…" : "Speichern"}
        </Button>
      </div>
    </Card>
  );
}
