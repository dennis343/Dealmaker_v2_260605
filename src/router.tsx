import { QueryClient } from "@tanstack/react-query";
import { createRouter, Link, useRouter } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { routeTree } from "./routeTree.gen";
import { trackError } from "@/lib/errorLogger";
import { copyToClipboard } from "@/lib/clipboard";
import { toast } from "sonner";

function DefaultErrorComponent({ error, reset }: { error: Error; reset: () => void }) {
  const router = useRouter();
  const [errorId, setErrorId] = useState<string>("");
  useEffect(() => {
    setErrorId(trackError("router.default", error, { severity: "critical" }));
  }, [error]);
  return (
    <div className="flex min-h-[60vh] items-center justify-center px-4">
      <div className="max-w-md text-center">
        <h1 className="font-serif text-xl">Etwas ist schiefgegangen</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Wir wurden automatisch informiert. Versuche es erneut – nenne dem Support sonst diese Fehler-ID:
        </p>
        {errorId && (
          <button
            type="button"
            onClick={() => {
              if (copyToClipboard(errorId)) toast.success("Fehler-ID kopiert");
              else toast.error("Konnte nicht kopieren");
            }}
            className="mt-3 inline-flex items-center rounded-md border border-border bg-muted px-3 py-1.5 font-mono text-xs hover:bg-muted/70"
          >
            {errorId}
          </button>
        )}
        <p className="mt-3 text-xs text-muted-foreground/80 break-words">{error.message}</p>
        <div className="mt-6 flex items-center justify-center gap-2">
          <button onClick={() => { router.invalidate(); reset(); }} className="rounded-md bg-primary px-4 py-2 text-sm text-primary-foreground">Erneut versuchen</button>
          <Link to="/" className="rounded-md border border-border px-4 py-2 text-sm">Zur Startseite</Link>
        </div>
      </div>
    </div>
  );
}

export const getRouter = () => {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        // Reduce redundant network traffic for fast UX with many entries
        staleTime: 30_000,
        gcTime: 5 * 60_000,
        refetchOnWindowFocus: false,
        retry: 1,
      },
      mutations: { retry: 0 },
    },
  });

  const router = createRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: true,
    // Intent-Preload (Hover/Focus): Loader läuft schon beim Hover, fetcht aber
    // nur, wenn Query-Cache (queries.staleTime=30s) leer/stale ist.
    defaultPreload: "intent",
    defaultPreloadStaleTime: 0, // Query verwaltet Freshness
    // Spinner nur bei spürbarem Laden; vermeidet Flash bei Cache-Hits.
    defaultPendingMs: 200,
    defaultPendingMinMs: 0,
    defaultErrorComponent: DefaultErrorComponent,
  });

  return router;
};
