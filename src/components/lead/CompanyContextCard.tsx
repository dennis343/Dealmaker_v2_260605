// Phase 4 H — UI-Karte im Lead-Detail.
// User trägt eine Firmen-Webseite ein, der Server crawlt sie und cached den
// extrahierten Klartext (max. 3000 Zeichen) in deals.company_context. Der
// Text steht danach als Realitäts-Anker für Sparring-Sessions zur Verfügung.
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Loader2, Globe, RefreshCw, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { crawlLeadCompanyContext } from "@/lib/lead-context.functions";

type Props = {
  leadId: string;
  initialUrl: string | null;
  initialContext: string | null;
  fetchedAt: string | null;
};

export function CompanyContextCard({ leadId, initialUrl, initialContext, fetchedAt }: Props) {
  const qc = useQueryClient();
  const [url, setUrl] = useState(initialUrl ?? "");
  const crawl = useServerFn(crawlLeadCompanyContext);

  const mutation = useMutation({
    mutationFn: () => crawl({ data: { leadId, url: url.trim() } }),
    onSuccess: (res) => {
      toast.success(`Kontext gespeichert (${res.chars} Zeichen)`);
      qc.invalidateQueries({ queryKey: ["lead", leadId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const hasContext = !!initialContext && initialContext.length > 0;

  return (
    <Card className="p-4 space-y-3">
      <div className="flex items-center gap-2">
        <Globe className="h-4 w-4 text-primary" />
        <div className="font-medium text-sm">Firmen-Kontext (für Sparring & KI)</div>
        {hasContext ? (
          <span className="ml-auto text-[10px] text-muted-foreground inline-flex items-center gap-1">
            <CheckCircle2 className="h-3 w-3 text-emerald-600" />
            {fetchedAt ? new Date(fetchedAt).toLocaleDateString() : ""}
          </span>
        ) : null}
      </div>
      <p className="text-xs text-muted-foreground">
        Trage die Webseite des Unternehmens ein. Der extrahierte Klartext (max. 3000 Zeichen) wird
        als Kontext-Anker für KI-Sparring und Live-Coaching verwendet.
      </p>
      <div className="flex gap-2">
        <Input
          type="url"
          placeholder="https://beispielfirma.de"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          disabled={mutation.isPending}
        />
        <Button
          onClick={() => mutation.mutate()}
          disabled={mutation.isPending || url.trim().length < 8}
          size="sm"
        >
          {mutation.isPending ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : hasContext ? (
            <RefreshCw className="h-4 w-4" />
          ) : (
            "Abrufen"
          )}
        </Button>
      </div>
      {hasContext ? (
        <details className="text-xs">
          <summary className="cursor-pointer text-muted-foreground hover:text-foreground">
            Kontext-Auszug ({initialContext!.length} Zeichen)
          </summary>
          <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap rounded bg-muted/40 p-2 font-sans text-[11px]">
            {initialContext}
          </pre>
        </details>
      ) : null}
    </Card>
  );
}
