import { useEffect, useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Outlet, createRootRouteWithContext, useRouter, HeadContent, Scripts, Link } from "@tanstack/react-router";
import appCss from "../styles.css?url";
import { AuthProvider } from "@/lib/auth";
import { Toaster } from "@/components/ui/sonner";
import { GlobalLiveCoachingMount } from "@/components/call-intelligence/GlobalLiveCoachingMount";
import { VersionUpdateBanner } from "@/components/VersionUpdateBanner";
import { InstanceBrandingMount } from "@/components/InstanceBrandingMount";
import { ModuleSyncMount } from "@/components/ModuleSyncMount";
import { WelcomeDialog } from "@/components/WelcomeDialog";
import { trackError } from "@/lib/errorLogger";
import { copyToClipboard } from "@/lib/clipboard";
import { toast } from "sonner";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-6xl font-serif text-primary">404</h1>
        <p className="mt-2 text-sm text-muted-foreground">Diese Seite existiert nicht.</p>
        <Link to="/" className="mt-6 inline-block rounded-md bg-primary px-4 py-2 text-sm text-primary-foreground">Zur Startseite</Link>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: { error: Error; reset: () => void }) {
  const router = useRouter();
  const [errorId, setErrorId] = useState<string>("");
  useEffect(() => {
    const id = trackError("route.error", error, { severity: "critical" });
    setErrorId(id);
  }, [error]);
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="font-serif text-xl text-foreground">Etwas ist schiefgegangen</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Wir wurden automatisch informiert. Versuche es bitte erneut. Wenn das Problem bleibt, gib dem Support diese Fehler-ID:
        </p>
        {errorId && (
          <button
            type="button"
            onClick={() => {
              if (copyToClipboard(errorId)) toast.success("Fehler-ID kopiert");
              else toast.error("Konnte nicht kopieren");
            }}
            className="mt-3 inline-flex items-center gap-2 rounded-md border border-border bg-muted px-3 py-1.5 font-mono text-xs text-foreground hover:bg-muted/70"
            title="Klicken zum Kopieren"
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

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover, maximum-scale=1" },
      { title: "Anwalt — Lead & Case Control Center" },
      { name: "description", content: "Internes Sales-, Lead- und Case-Control-Center der Kanzlei Anwalt & Partner." },
      { name: "robots", content: "noindex, nofollow" },
      { name: "theme-color", content: "#0F2A47" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-status-bar-style", content: "black-translucent" },
      { name: "apple-mobile-web-app-title", content: "Anwalt" },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "manifest", href: "/manifest.webmanifest" },
      { rel: "icon", href: "/favicon.ico?v=2", sizes: "any" },
      { rel: "icon", href: "/favicon-32.png?v=2", type: "image/png", sizes: "32x32" },
      { rel: "icon", href: "/favicon-16.png?v=2", type: "image/png", sizes: "16x16" },
      { rel: "icon", href: "/favicon-96.png?v=2", type: "image/png", sizes: "96x96" },
      { rel: "icon", href: "/icon-192.png?v=2", type: "image/png", sizes: "192x192" },
      { rel: "icon", href: "/icon-512.png?v=2", type: "image/png", sizes: "512x512" },
      { rel: "apple-touch-icon", href: "/apple-touch-icon.png?v=2", sizes: "180x180" },
      { rel: "apple-touch-icon", href: "/apple-touch-icon-180.png?v=2", sizes: "180x180" },
      { rel: "apple-touch-icon", href: "/apple-touch-icon-167.png?v=2", sizes: "167x167" },
      { rel: "apple-touch-icon", href: "/apple-touch-icon-152.png?v=2", sizes: "152x152" },
      { rel: "apple-touch-icon", href: "/apple-touch-icon-120.png?v=2", sizes: "120x120" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: React.ReactNode }) {
  return (
    <html lang="de">
      <head><HeadContent /></head>
      <body>{children}<Scripts /></body>
    </html>
  );
}

function GlobalErrorHandlersMount() {
  useEffect(() => {
    void import("@/lib/errorLogger").then((m) => m.installGlobalErrorHandlers());
  }, []);
  return null;
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <GlobalErrorHandlersMount />
        <InstanceBrandingMount />
        <ModuleSyncMount />
        <WelcomeDialog />
        <Outlet />
        <GlobalLiveCoachingMount />
        <VersionUpdateBanner />
        <Toaster />
      </AuthProvider>
    </QueryClientProvider>
  );
}
