// Mein Profil — vorher: 8 Tabs (Konto, Sicherheit, Geräte, Verbindungen, Video, Tarif, Handbuch, Changelog)
// + Tour-Buttons im Header.
// Neu: 4 zusammengeführte Tabs:
//   1. "Konto & Sicherheit"  — Stammdaten + 2FA + Geräte
//   2. "Verbindungen"        — Persönliche Drittanbieter + Video-Dienste
//   3. "Tarif"               — unverändert
//   4. "Hilfe & Updates"     — Onboarding-Tour-Karte (prominent), Handbuch, Changelog
// Kein Inhalt geht verloren — nur die Container werden zusammengefasst.
import { createFileRoute, useSearch, useNavigate, Outlet, useMatches } from "@tanstack/react-router";
import { useAuth } from "@/lib/auth";
import { Card } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SecurityPanel } from "@/components/SecurityPanel";
import { DeviceManager } from "@/components/DeviceManager";
import { AudioDeviceTester } from "@/components/AudioDeviceTester";
import { UserConnectionsPanel } from "@/components/UserConnectionsPanel";
import { ShieldCheck, PlugZap, Receipt, BookOpen, Sparkles } from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation } from "@tanstack/react-query";
import { resetFeatureTour } from "@/lib/feature-tour.functions";
import { startFeatureTour, TOUR_KEY } from "@/components/ProductionFeatureTour";
import { startDemoUserTour, DEMO_TOUR_KEY } from "@/components/DemoUserTour";
import { toast } from "sonner";
import { z } from "zod";
import CAMPricingPage from "@/components/CAMPricingPage";
import { VideoIntegrationsSection } from "@/components/sections/VideoIntegrationsSection";
import { PersonalApiKeysSection } from "@/components/sections/PersonalApiKeysSection";
import { HelpSection } from "@/components/sections/HelpSection";
import { ChangelogSection } from "@/components/sections/ChangelogSection";
import { NotificationPreferencesCard } from "@/components/NotificationPreferencesCard";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";

const TABS = ["konto", "verbindungen", "tarif", "hilfe"] as const;
const search = z.object({ tab: z.enum(TABS).optional() });

const TAB_META: Record<(typeof TABS)[number], { label: string; desc: string }> = {
  konto:        { label: "Konto & Sicherheit", desc: "Stammdaten, Zwei-Faktor-Authentifizierung und gekoppelte Geräte." },
  verbindungen: { label: "Verbindungen",        desc: "Persönliche Konten: Telefonie, Calendly, Zoom & Google Meet." },
  tarif:        { label: "Tarif",               desc: "Aktueller Tarif und buchbare Add-ons der Organisation." },
  hilfe:        { label: "Hilfe & Updates",     desc: "Onboarding-Tour, Handbuch und Changelog – alles an einem Ort." },
};

export const Route = createFileRoute("/_authenticated/profile")({
  component: ProfilePage,
  validateSearch: search,
  head: () => ({ meta: [{ title: "Mein Profil" }] }),
});

function ProfilePage() {
  const matches = useMatches();
  const isChild = matches[matches.length - 1]?.routeId !== "/_authenticated/profile";
  if (isChild) return <Outlet />;

  const { user, membership } = useAuth();
  const { tab } = useSearch({ from: "/_authenticated/profile" });
  const navigate = useNavigate({ from: "/profile" });
  const current = tab ?? "konto";

  const reset = useServerFn(resetFeatureTour);
  const restartTour = useMutation({
    mutationFn: () => reset({ data: { tourKey: TOUR_KEY } }),
    onSuccess: () => {
      toast.success("Produkt-Tour zurückgesetzt – sie startet jetzt.");
      startFeatureTour();
    },
    onError: (e: any) => toast.error(e?.message ?? "Konnte Tour nicht zurücksetzen."),
  });
  const restartDemoTour = useMutation({
    mutationFn: () => reset({ data: { tourKey: DEMO_TOUR_KEY } }),
    onSuccess: () => {
      toast.success("Demo-Tour gestartet.");
      startDemoUserTour();
    },
    onError: (e: any) => toast.error(e?.message ?? "Konnte Demo-Tour nicht starten."),
  });

  const isDemoUser = membership?.role_name === "Demo-User";

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-5xl mx-auto space-y-6">
      <div>
        <h1 className="font-serif text-2xl sm:text-3xl">Mein Profil</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Konto, Verbindungen, Tarif sowie Hilfe & Updates – alles an einem Ort.
        </p>
      </div>

      <Tabs value={current} onValueChange={(v) => navigate({ search: { tab: v as any }, replace: true })}>
        <TabsList className="flex w-full overflow-x-auto md:grid md:grid-cols-4">
          <TabsTrigger value="konto"        title={TAB_META.konto.desc}><ShieldCheck className="h-4 w-4 mr-2" />Konto & Sicherheit</TabsTrigger>
          <TabsTrigger value="verbindungen" title={TAB_META.verbindungen.desc}><PlugZap className="h-4 w-4 mr-2" />Verbindungen</TabsTrigger>
          <TabsTrigger value="tarif"        title={TAB_META.tarif.desc}><Receipt className="h-4 w-4 mr-2" />Tarif</TabsTrigger>
          <TabsTrigger value="hilfe"        title={TAB_META.hilfe.desc}><BookOpen className="h-4 w-4 mr-2" />Hilfe & Updates</TabsTrigger>
        </TabsList>

        <p className="text-xs text-muted-foreground mt-2 px-1">{TAB_META[current as keyof typeof TAB_META].desc}</p>

        {/* TAB 1: Konto & Sicherheit */}
        <TabsContent value="konto" className="mt-4 space-y-4">
          <Card className="p-5 space-y-4">
            <div>
              <h2 className="font-medium">Kontoinformationen</h2>
              <p className="text-sm text-muted-foreground">Stammdaten deines Benutzerkontos. Änderungen erfolgen über die Administration.</p>
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <Label>E-Mail</Label>
                <Input value={user?.email ?? ""} readOnly />
              </div>
              <div>
                <Label>Rolle</Label>
                <Input value={membership?.role_name ?? "Kein Zugriff"} readOnly />
              </div>
            </div>
          </Card>

          <Card className="p-5 space-y-3">
            <div>
              <h2 className="font-medium">Sicherheit</h2>
              <p className="text-sm text-muted-foreground">Aktiviere die Zwei-Faktor-Authentifizierung, um dein Konto zusätzlich zu schützen.</p>
            </div>
            <SecurityPanel />
          </Card>

          <Card className="p-5 space-y-3">
            <div>
              <h2 className="font-medium">Geräte</h2>
              <p className="text-sm text-muted-foreground">Koppele dein Smartphone als zusätzliches Gerät. Maximal 3 aktive Geräte pro Benutzer.</p>
            </div>
            <DeviceManager />
            <Separator />
            <AudioDeviceTester />
          </Card>

          <NotificationPreferencesCard />
        </TabsContent>

        {/* TAB 2: Verbindungen */}
        <TabsContent value="verbindungen" className="mt-4 space-y-4">
          <UserConnectionsPanel />
          <Card className="p-5">
            <div className="mb-3">
              <h2 className="font-medium">Video-Dienste</h2>
              <p className="text-sm text-muted-foreground">Eigene Zoom- oder Google-Meet-Verbindung für Termine.</p>
            </div>
            <VideoIntegrationsSection withHeader={false} />
          </Card>
          <PersonalApiKeysSection />
        </TabsContent>

        {/* TAB 3: Tarif */}
        <TabsContent value="tarif" className="mt-4">
          <CAMPricingPage compact />
        </TabsContent>

        {/* TAB 4: Hilfe & Updates */}
        <TabsContent value="hilfe" className="mt-4 space-y-4">
          {/* Onboarding-Tour prominent als erste Karte */}
          <Card className="p-5 flex flex-col sm:flex-row sm:items-center gap-4">
            <div className="h-10 w-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <Sparkles className="h-5 w-5" />
            </div>
            <div className="flex-1">
              <h3 className="font-medium">Onboarding-Tour</h3>
              <p className="text-sm text-muted-foreground">
                Lerne in wenigen Minuten alle wichtigen Bereiche von Dealmaker CRM kennen.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {isDemoUser && (
                <Button
                  size="sm"
                  onClick={() => restartDemoTour.mutate()}
                  disabled={restartDemoTour.isPending}
                >
                  <Sparkles className="h-3.5 w-3.5 mr-1.5" />
                  {restartDemoTour.isPending ? "Starte …" : "Demo-Tour starten"}
                </Button>
              )}
              <Button
                size="sm"
                variant={isDemoUser ? "outline" : "default"}
                onClick={() => restartTour.mutate()}
                disabled={restartTour.isPending}
              >
                <Sparkles className="h-3.5 w-3.5 mr-1.5" />
                {restartTour.isPending ? "Starte …" : "Tour jetzt starten"}
              </Button>
            </div>
          </Card>

          <Card className="p-5">
            <div className="mb-3">
              <h2 className="font-medium">Handbuch</h2>
              <p className="text-sm text-muted-foreground">Kurzanleitungen zu allen Modulen – durchsuchbar.</p>
            </div>
            <HelpSection withHeader={false} />
          </Card>

          <Card className="p-5">
            <div className="mb-3">
              <h2 className="font-medium">Changelog</h2>
              <p className="text-sm text-muted-foreground">Was sich in der App zuletzt geändert hat.</p>
            </div>
            <ChangelogSection withHeader={false} />
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
