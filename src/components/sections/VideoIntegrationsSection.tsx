import { useEffect, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { Video, Link2, CheckCircle2, AlertTriangle, Loader2 } from "lucide-react";
import {
  listMyVideoIntegrations, startVideoOAuth, upsertManualVideoUrl,
  setDefaultVideoIntegration, disconnectVideoIntegration, testVideoIntegration,
} from "@/lib/video-integrations.functions";

export function VideoIntegrationsSection({ withHeader = true }: { withHeader?: boolean }) {
  const qc = useQueryClient();
  const list = useServerFn(listMyVideoIntegrations);
  const start = useServerFn(startVideoOAuth);
  const upsertManual = useServerFn(upsertManualVideoUrl);
  const setDefault = useServerFn(setDefaultVideoIntegration);
  const disconnect = useServerFn(disconnectVideoIntegration);
  const test = useServerFn(testVideoIntegration);

  const { data, isLoading } = useQuery({ queryKey: ["video-integrations"], queryFn: () => list() });
  const integrations: any[] = data?.integrations ?? [];
  const manual = integrations.find((i) => i.provider === "manual");
  const [manualUrl, setManualUrl] = useState("");

  useEffect(() => { setManualUrl(manual?.manual_meeting_url ?? ""); }, [manual?.manual_meeting_url]);

  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    const ok = sp.get("zoom_connected") || sp.get("google_connected");
    const err = sp.get("zoom_error") || sp.get("google_error");
    if (ok) toast.success("Videodienst verbunden.");
    if (err) toast.error(`Verbindung fehlgeschlagen: ${err}`);
    if (ok || err) {
      const url = new URL(window.location.href);
      ["zoom_connected","google_connected","zoom_error","google_error"].forEach(k => url.searchParams.delete(k));
      window.history.replaceState({}, "", url.toString());
    }
  }, []);

  const m = useMutation({
    mutationFn: async (fn: () => Promise<any>) => fn(),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["video-integrations"] }),
  });

  async function go(provider: "zoom" | "google_meet") {
    try {
      const res = await start({ data: { provider } });
      window.location.href = res.url;
    } catch (e: any) { toast.error(e.message ?? "OAuth-Start fehlgeschlagen"); }
  }

  return (
    <div className="space-y-6">
      {withHeader && (
        <div>
          <h2 className="font-serif text-xl">Video-Dienste</h2>
          <p className="text-sm text-muted-foreground mt-1">
            Verbinde Zoom oder Google Meet, damit Phasen-Automationen automatisch persönliche Meeting-Links erzeugen können.
            Alternativ kannst du einen festen Fallback-Link hinterlegen.
          </p>
        </div>
      )}

      {isLoading ? (
        <Card className="p-6 flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Lade...
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          <ProviderCard
            title="Zoom" icon={<Video className="h-5 w-5" />}
            integ={integrations.find((i) => i.provider === "zoom")}
            onConnect={() => go("zoom")}
            onSetDefault={(id: string) => m.mutate(() => setDefault({ data: { id } }))}
            onDisconnect={(id: string) => m.mutate(() => disconnect({ data: { id } }))}
            onTest={async (id: string) => {
              try { const r = await test({ data: { id } }); r.ok ? toast.success("Test erfolgreich") : toast.error(`Test fehlgeschlagen: ${(r as any).error}`); }
              catch (e: any) { toast.error(e.message); }
            }}
          />
          <ProviderCard
            title="Google Meet" icon={<Video className="h-5 w-5" />}
            integ={integrations.find((i) => i.provider === "google_meet")}
            onConnect={() => go("google_meet")}
            onSetDefault={(id: string) => m.mutate(() => setDefault({ data: { id } }))}
            onDisconnect={(id: string) => m.mutate(() => disconnect({ data: { id } }))}
            onTest={async (id: string) => {
              try { const r = await test({ data: { id } }); r.ok ? toast.success("Test erfolgreich") : toast.error(`Test fehlgeschlagen: ${(r as any).error}`); }
              catch (e: any) { toast.error(e.message); }
            }}
          />
        </div>
      )}

      <Card className="p-6 space-y-3">
        <div className="flex items-center gap-2">
          <Link2 className="h-5 w-5" />
          <h3 className="font-medium">Manueller Fallback-Link</h3>
          {manual && <Badge variant="secondary">aktiv</Badge>}
        </div>
        <p className="text-xs text-muted-foreground">
          Wenn du keinen OAuth-Anbieter verbinden möchtest, kannst du hier einen festen Meeting-Link hinterlegen.
        </p>
        <Label htmlFor="manualUrl" className="text-xs">Meeting-URL</Label>
        <Input id="manualUrl" type="url" placeholder="https://..." value={manualUrl} onChange={(e) => setManualUrl(e.target.value)} />
        <div className="flex gap-2">
          <Button size="sm" onClick={() => m.mutate(() => upsertManual({ data: { url: manualUrl || null } }).then(() => toast.success("Gespeichert")))}>
            Speichern
          </Button>
          {manual && (
            <Button size="sm" variant="outline" onClick={() => m.mutate(() => upsertManual({ data: { url: null } }).then(() => { setManualUrl(""); toast.success("Entfernt"); }))}>
              Entfernen
            </Button>
          )}
        </div>
      </Card>

      <Card className="p-4 text-xs text-muted-foreground space-y-1">
        <p><strong>Standard-Auswahl:</strong> Markiere genau einen Dienst als Standard. Phasen-Automationen mit „Provider: Standard des Eigentümers" verwenden diesen.</p>
        <p><strong>Sicherheit:</strong> Tokens werden verschlüsselt gespeichert und sind nur server-seitig zugänglich.</p>
      </Card>
    </div>
  );
}

function ProviderCard({ title, icon, integ, onConnect, onSetDefault, onDisconnect, onTest }: any) {
  const connected = !!integ && integ.status === "active";
  return (
    <Card className="p-5 space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">{icon}<h3 className="font-medium">{title}</h3></div>
        {connected ? (
          <Badge className="gap-1"><CheckCircle2 className="h-3 w-3" />Verbunden</Badge>
        ) : integ ? (
          <Badge variant="destructive" className="gap-1"><AlertTriangle className="h-3 w-3" />{integ.status}</Badge>
        ) : (
          <Badge variant="secondary">Nicht verbunden</Badge>
        )}
      </div>
      {integ && (
        <div className="text-xs text-muted-foreground space-y-1">
          {integ.account_email && <div>Konto: {integ.account_email}</div>}
          {integ.last_error && <div className="text-destructive">Letzter Fehler: {integ.last_error}</div>}
          {integ.is_default && <Badge variant="outline">Standard</Badge>}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {!integ && <Button size="sm" onClick={onConnect}>Verbinden</Button>}
        {integ && (
          <>
            <Button size="sm" variant="outline" onClick={() => onTest(integ.id)}>Testen</Button>
            {!integ.is_default && <Button size="sm" variant="outline" onClick={() => onSetDefault(integ.id)}>Als Standard</Button>}
            <Button size="sm" variant="ghost" onClick={() => onDisconnect(integ.id)}>Trennen</Button>
            <Button size="sm" variant="outline" onClick={onConnect}>Neu verbinden</Button>
          </>
        )}
      </div>
    </Card>
  );
}
