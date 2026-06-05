import { useEffect, lazy, Suspense } from "react";
import { createFileRoute, Outlet, Navigate, useRouterState } from "@tanstack/react-router";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/AppSidebar";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/integrations/supabase/client";
import { Logo } from "@/components/Logo";
import { installGlobalErrorHandlers } from "@/lib/errorLogger";
import { useInboundCallNotifier } from "@/hooks/useInboundCallNotifier";
import { ActiveCallProvider } from "@/lib/active-call";
import { FloatingCallIntelligence } from "@/components/FloatingCallIntelligence";
import { PaymentTestModeBanner } from "@/components/PaymentTestModeBanner";
import { DemoModeBanner } from "@/components/DemoModeBanner";
import { OnboardingNudge } from "@/components/OnboardingNudge";
import { ConnectionsNudge } from "@/components/ConnectionsNudge";
import { ModuleOrientation } from "@/components/ModuleOrientation";
import { useDemoAutoLogout } from "@/hooks/useDemoAutoLogout";
import { useInstanceName } from "@/hooks/useInstanceName";

// Nicht-kritische Overlays werden erst nach dem ersten Render geladen.
// Sie sind entweder user-getriggert (Feedback, AreasOverview) oder erscheinen
// erst nach Onboarding-/Demo-Bedingung (Tours).
const FeedbackWidget = lazy(() =>
  import("@/components/FeedbackWidget").then((m) => ({ default: m.FeedbackWidget })),
);
const ProductionFeatureTour = lazy(() =>
  import("@/components/ProductionFeatureTour").then((m) => ({ default: m.ProductionFeatureTour })),
);
const DemoUserTour = lazy(() =>
  import("@/components/DemoUserTour").then((m) => ({ default: m.DemoUserTour })),
);
const AreasOverview = lazy(() =>
  import("@/components/AreasOverview").then((m) => ({ default: m.AreasOverview })),
);

function AdminBreadcrumb() {
  const { instanceName } = useInstanceName();
  return (
    <div className="text-xs text-muted-foreground min-w-0 flex items-center truncate">
      <span className="truncate">{instanceName ?? "Dealmaker CRM"}</span>
      <span className="opacity-40 mx-2 hidden sm:inline">·</span>
      <span className="hidden sm:inline">Administration</span>
    </div>
  );
}

export const Route = createFileRoute("/_authenticated")({ component: Layout });

function Layout() {
  const { user, membership, loading } = useAuth();
  const locationHref = useRouterState({
    select: (state) => `${state.location.pathname}${state.location.searchStr}${state.location.hash}`,
  });
  const loginRedirect = locationHref.startsWith("/login") ? "/" : locationHref;
  useEffect(() => { installGlobalErrorHandlers(); }, []);
  useInboundCallNotifier();
  useDemoAutoLogout();
  if (loading) return <div className="min-h-screen flex items-center justify-center text-muted-foreground text-sm">Wird geladen …</div>;
  if (!user) return <Navigate to="/login" search={{ redirect: loginRedirect }} replace />;
  if (!membership) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background p-6">
        <div className="max-w-md text-center">
          <Logo />
          <h1 className="mt-6 font-serif text-2xl text-foreground">Auf der Warteliste</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Dein Account ({user.email}) wurde registriert, aber noch nicht freigeschaltet.
            Ein Administrator prüft Deine Anfrage und weist Dir eine Rolle zu. Du erhältst Zugang, sobald das erfolgt ist.
          </p>
          <button
            onClick={async () => { await supabase.auth.signOut(); window.location.href = "/login"; }}
            className="mt-6 text-xs text-muted-foreground underline hover:text-foreground"
          >
            Abmelden
          </button>
        </div>
      </div>
    );
  }

  return (
    <ActiveCallProvider>
      <SidebarProvider>
        <div className="min-h-screen flex w-full">
          <AppSidebar />
          <div className="flex-1 flex flex-col min-w-0">
            <PaymentTestModeBanner />
            <DemoModeBanner />
            <OnboardingNudge />
            <ConnectionsNudge />
            <ModuleOrientation />
            <header className="sticky top-0 z-30 flex items-center gap-2 sm:gap-3 border-b bg-card/95 backdrop-blur supports-[backdrop-filter]:bg-card/80 px-3 sm:px-4 pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] pt-[env(safe-area-inset-top)] h-[calc(3.5rem+env(safe-area-inset-top))]">
              <SidebarTrigger className="min-h-11 min-w-11" />
              <AdminBreadcrumb />
              <span
                className="ml-auto shrink-0 inline-flex items-center rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider text-amber-700 dark:text-amber-300"
                title="Diese Anwendung befindet sich in der Beta-Phase"
              >
                Beta
              </span>
            </header>
            <main className="flex-1 overflow-auto pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]"><Outlet /></main>
          </div>
          <Suspense fallback={null}>
            <FeedbackWidget />
          </Suspense>
          <FloatingCallIntelligence />
          <Suspense fallback={null}>
            <ProductionFeatureTour />
            <DemoUserTour enabled={membership.role_name === "Demo-User"} />
            <AreasOverview />
          </Suspense>
        </div>
      </SidebarProvider>
    </ActiveCallProvider>
  );
}
