// Persönliche AI-Provider-Keys — vom Nutzer selbst verwaltet.
// Werden bevorzugt vor Org-Keys verwendet (siehe aiProvider Hierarchie).
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Key, Trash2, Loader2 } from "lucide-react";
import { listMyApiKeys, setMyApiKey, deleteMyApiKey } from "@/lib/ai-keys.functions";
import { useAuth } from "@/lib/auth";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";

const PROVIDERS = ["openai", "anthropic", "mistral"] as const;
type Provider = typeof PROVIDERS[number];

export function PersonalApiKeysSection() {
  const qc = useQueryClient();
  const { membership } = useAuth();
  const orgId = membership?.organization_id ?? null;
  const fetchKeys = useServerFn(listMyApiKeys);
  const setKey = useServerFn(setMyApiKey);
  const delKey = useServerFn(deleteMyApiKey);
  const { data, isLoading } = useQuery({
    queryKey: ["my-api-keys", orgId],
    enabled: !!orgId,
    queryFn: () => fetchKeys({ data: { organizationId: orgId! } }),
  });
  const setMut = useMutation({
    mutationFn: (v: { provider: Provider; apiKey: string }) =>
      setKey({ data: { organizationId: orgId!, ...v } }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["my-api-keys", orgId] }); toast.success("Persönlicher Schlüssel gespeichert"); },
    onError: (e: Error) => toast.error(e.message),
  });
  const delMut = useMutation({
    mutationFn: (v: { provider: Provider }) =>
      delKey({ data: { organizationId: orgId!, ...v } }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["my-api-keys", orgId] }); toast.success("Schlüssel entfernt"); },
    onError: (e: Error) => toast.error(e.message),
  });

  const byProvider = new Map((data ?? []).map((k) => [k.provider as Provider, k]));

  if (!orgId) {
    return <Card className="p-5 text-sm text-muted-foreground">Keine aktive Organisation.</Card>;
  }


  return (
    <Card className="p-5 space-y-4">
      <div>
        <h2 className="font-medium flex items-center gap-2"><Key className="h-4 w-4" /> Persönliche KI-Schlüssel</h2>
        <p className="text-sm text-muted-foreground mt-1">
          Eigene API-Keys für OpenAI / Anthropic / Mistral. Werden bevorzugt vor Organisations- und System-Keys verwendet
          und nur für deine eigenen KI-Aufrufe genutzt.
        </p>
      </div>
      {isLoading ? (
        <div className="flex items-center text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin mr-2" /> Lade…</div>
      ) : (
        <div className="space-y-3">
          {PROVIDERS.map((p) => {
            const ex = byProvider.get(p);
            return (
              <div key={p} className="border rounded-md p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="font-medium capitalize text-sm">{p}</div>
                    {ex ? (
                      <div className="text-xs text-muted-foreground flex items-center gap-2 mt-1">
                        <span className="font-mono">{ex.key_masked}</span>
                        <Badge variant={ex.is_valid === false ? "destructive" : "secondary"}>
                          {ex.is_valid === null ? "ungeprüft" : ex.is_valid ? "gültig" : "ungültig"}
                        </Badge>
                      </div>
                    ) : (
                      <div className="text-xs text-muted-foreground mt-1">Kein eigener Schlüssel — Org/System wird verwendet.</div>
                    )}
                  </div>
                  {ex && (
                    <Button size="sm" variant="ghost" onClick={() => delMut.mutate({ provider: p })}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </div>
                <KeyForm provider={p} pending={setMut.isPending} onSave={(k) => setMut.mutate({ provider: p, apiKey: k })} />
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}

function KeyForm({ provider, onSave, pending }: { provider: Provider; onSave: (k: string) => void; pending: boolean }) {
  const [v, setV] = useState("");
  return (
    <form
      className="flex gap-2 items-end"
      onSubmit={(e) => { e.preventDefault(); if (v.trim().length >= 10) { onSave(v.trim()); setV(""); } }}
    >
      <div className="flex-1">
        <Label htmlFor={`my-k-${provider}`} className="text-xs sr-only">Schlüssel</Label>
        <Input
          id={`my-k-${provider}`}
          type="password"
          autoComplete="off"
          value={v}
          onChange={(e) => setV(e.target.value)}
          placeholder={provider === "openai" ? "sk-..." : provider === "anthropic" ? "sk-ant-..." : "Mistral key"}
        />
      </div>
      <Button size="sm" type="submit" disabled={pending || v.trim().length < 10}>Speichern</Button>
    </form>
  );
}
