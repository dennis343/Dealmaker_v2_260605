// Public "Rechtliche Hinweise" page — listet eingesetzte SDKs / Open-Source-Bibliotheken
// inkl. Lizenzform sowie eine Transparenz-Erklärung zum Einsatz von KI im
// Entwicklungs- und Produktprozess. Erreichbar unter /legal-notices und aus dem
// Sidebar-Footer verlinkt. Keine Auth nötig (typische Anforderung an Legal-Seiten).
import { createFileRoute, Link } from "@tanstack/react-router";
import { APP_VERSION } from "@/lib/version";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

export const Route = createFileRoute("/legal-notices")({
  head: () => ({
    meta: [
      { title: "Rechtliche Hinweise & Open-Source-Lizenzen" },
      { name: "description", content: "Open-Source-Lizenzen, eingesetzte SDKs und KI-Transparenzhinweise dieser Anwendung." },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: LegalNoticesPage,
});

type Pkg = { name: string; license: string; url: string; purpose: string };

// Kuratierte Liste der wichtigsten produktiven Abhängigkeiten (siehe package.json).
// Aktualisieren, wenn neue Kernabhängigkeiten dazukommen oder entfernt werden.
const PACKAGES: { group: string; items: Pkg[] }[] = [
  {
    group: "Framework & Build",
    items: [
      { name: "React", license: "MIT", url: "https://github.com/facebook/react", purpose: "UI-Bibliothek" },
      { name: "React DOM", license: "MIT", url: "https://github.com/facebook/react", purpose: "DOM-Renderer für React" },
      { name: "TanStack Start", license: "MIT", url: "https://github.com/TanStack/router", purpose: "Full-Stack React-Framework (SSR, Server Functions)" },
      { name: "TanStack Router", license: "MIT", url: "https://github.com/TanStack/router", purpose: "Typsicheres Routing" },
      { name: "TanStack Query", license: "MIT", url: "https://github.com/TanStack/query", purpose: "Server-State / Caching" },
      { name: "Vite", license: "MIT", url: "https://github.com/vitejs/vite", purpose: "Build-Tool & Dev-Server" },
      { name: "TypeScript", license: "Apache-2.0", url: "https://github.com/microsoft/TypeScript", purpose: "Typsystem" },
      { name: "Zod", license: "MIT", url: "https://github.com/colinhacks/zod", purpose: "Schema-Validierung" },
    ],
  },
  {
    group: "UI & Design-System",
    items: [
      { name: "Radix UI (diverse Pakete)", license: "MIT", url: "https://github.com/radix-ui/primitives", purpose: "Barrierefreie UI-Primitives (Dialog, Menu, Tabs, …)" },
      { name: "shadcn/ui", license: "MIT", url: "https://github.com/shadcn-ui/ui", purpose: "UI-Komponenten-Vorlagen (auf Radix basierend)" },
      { name: "Tailwind CSS", license: "MIT", url: "https://github.com/tailwindlabs/tailwindcss", purpose: "Utility-CSS-Framework" },
      { name: "tailwind-merge", license: "MIT", url: "https://github.com/dcastil/tailwind-merge", purpose: "Tailwind-Klassen mergen" },
      { name: "class-variance-authority", license: "Apache-2.0", url: "https://github.com/joe-bell/cva", purpose: "Komponenten-Varianten" },
      { name: "clsx", license: "MIT", url: "https://github.com/lukeed/clsx", purpose: "Klassen-Komposition" },
      { name: "Lucide React", license: "ISC", url: "https://github.com/lucide-icons/lucide", purpose: "Icon-Set" },
      { name: "Sonner", license: "MIT", url: "https://github.com/emilkowalski/sonner", purpose: "Toast-Notifications" },
      { name: "cmdk", license: "MIT", url: "https://github.com/pacocoursey/cmdk", purpose: "Command-Menu" },
      { name: "Vaul", license: "MIT", url: "https://github.com/emilkowalski/vaul", purpose: "Drawer-Komponente" },
      { name: "Embla Carousel", license: "MIT", url: "https://github.com/davidjerleke/embla-carousel", purpose: "Karussell" },
      { name: "react-day-picker", license: "MIT", url: "https://github.com/gpbl/react-day-picker", purpose: "Datepicker" },
      { name: "react-resizable-panels", license: "MIT", url: "https://github.com/bvaughn/react-resizable-panels", purpose: "Resizable-Layouts" },
      { name: "input-otp", license: "MIT", url: "https://github.com/guilhermerodz/input-otp", purpose: "OTP-Eingabefeld" },
      { name: "tw-animate-css", license: "MIT", url: "https://github.com/Wombosvideo/tw-animate-css", purpose: "Tailwind-Animationen" },
      { name: "Recharts", license: "MIT", url: "https://github.com/recharts/recharts", purpose: "Charts / Visualisierungen" },
    ],
  },
  {
    group: "Formulare & Interaktion",
    items: [
      { name: "React Hook Form", license: "MIT", url: "https://github.com/react-hook-form/react-hook-form", purpose: "Formular-State" },
      { name: "@hookform/resolvers", license: "MIT", url: "https://github.com/react-hook-form/resolvers", purpose: "Zod-Integration für Formulare" },
      { name: "dnd-kit", license: "MIT", url: "https://github.com/clauderic/dnd-kit", purpose: "Drag & Drop (Pipeline)" },
      { name: "date-fns", license: "MIT", url: "https://github.com/date-fns/date-fns", purpose: "Datums-Utilities" },
    ],
  },
  {
    group: "Backend, Integrationen & Zahlung",
    items: [
      { name: "Supabase JS SDK", license: "MIT", url: "https://github.com/supabase/supabase-js", purpose: "Datenbank, Auth, Storage (Managed-Cloud-Backend)" },
      { name: "Stripe Node SDK", license: "MIT", url: "https://github.com/stripe/stripe-node", purpose: "Zahlungsabwicklung (serverseitig)" },
      { name: "@stripe/stripe-js", license: "MIT", url: "https://github.com/stripe/stripe-js", purpose: "Stripe-Browser-SDK" },
      { name: "@stripe/react-stripe-js", license: "MIT", url: "https://github.com/stripe/react-stripe-js", purpose: "Stripe-Elements für React" },
    ],
  },
  {
    group: "Dokumente, Medien & Sonstiges",
    items: [
      { name: "jsPDF", license: "MIT", url: "https://github.com/parallax/jsPDF", purpose: "PDF-Erzeugung im Browser" },
      { name: "html2canvas", license: "MIT", url: "https://github.com/niklasvh/html2canvas", purpose: "HTML → Canvas / Screenshots" },
      { name: "modern-screenshot", license: "MIT", url: "https://github.com/qq15725/modern-screenshot", purpose: "DOM-Screenshots" },
      { name: "qrcode", license: "MIT", url: "https://github.com/soldair/node-qrcode", purpose: "QR-Code-Generierung" },
      { name: "React Email", license: "MIT", url: "https://github.com/resend/react-email", purpose: "Transaktions-E-Mail-Templates" },
    ],
  },
];

function LegalNoticesPage() {
  return (
    <div className="min-h-screen bg-muted/30 py-10 px-4">
      <div className="max-w-4xl mx-auto space-y-8">
        <header className="space-y-2">
          <div className="flex items-center gap-2">
            <Link to="/" className="text-xs text-muted-foreground hover:text-foreground underline">
              ← Zurück
            </Link>
            <span className="text-xs text-muted-foreground">·</span>
            <span className="text-xs text-muted-foreground">Anwendungsversion v{APP_VERSION}</span>
          </div>
          <h1 className="font-serif text-3xl text-foreground">Rechtliche Hinweise</h1>
          <p className="text-sm text-muted-foreground">
            Diese Seite dokumentiert die in dieser CRM-Anwendung eingesetzten Open-Source-Bibliotheken,
            Software-Development-Kits (SDKs) sowie Transparenzhinweise zum Einsatz von Künstlicher Intelligenz
            – im Sinne der Pflichten aus dem EU AI Act, der DSGVO und den jeweiligen Open-Source-Lizenzen.
          </p>
        </header>

        <Card className="p-6 space-y-3">
          <h2 className="font-semibold text-lg">1. Einsatz von Künstlicher Intelligenz</h2>
          <p className="text-sm text-muted-foreground">
            Diese Anwendung nutzt KI-gestützte Funktionen (z. B. Gesprächsanalyse, Live-Coaching,
            Zusammenfassungen, Texterkennung). Inhalte, die ganz oder überwiegend automatisiert durch
            KI erzeugt wurden, sind in der Oberfläche entsprechend als <em>KI-generiert</em> gekennzeichnet
            (z. B. „KI-Zusammenfassung", „KI-Vorschlag", „Live-Coach-Tipp").
          </p>
          <p className="text-sm text-muted-foreground">
            Bei der Entwicklung dieser Anwendung kommen KI-gestützte Code-Assistenten zum Einsatz.
            Generierter Code wird vor Übernahme geprüft. Lizenz- und Urheberrechte Dritter werden
            beachtet; Open-Source-Komponenten sind unten aufgeführt. Eine Auflistung verwendeter
            KI-Modelle/-Anbieter sowie Hinweise zur Datenverarbeitung enthält die Datenschutzerklärung.
          </p>
        </Card>

        <Card className="p-6 space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <h2 className="font-semibold text-lg">2. Eingesetzte SDKs & Open-Source-Bibliotheken</h2>
            <Badge variant="secondary" className="text-[10px]">Stand: Version v{APP_VERSION}</Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            Folgende Kernbibliotheken werden in dieser Anwendung verwendet. Die jeweilige Lizenz
            verbleibt beim Urheber. Vollständige Lizenztexte sind über die verlinkten Repositories
            abrufbar. Bei MIT/Apache-2.0/BSD/ISC-Lizenzen werden Copyright- und Lizenzhinweise
            der Urheber gewahrt.
          </p>

          <div className="space-y-6">
            {PACKAGES.map((grp) => (
              <div key={grp.group} className="space-y-2">
                <h3 className="font-medium text-sm uppercase tracking-wider text-muted-foreground">
                  {grp.group}
                </h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm border-collapse">
                    <thead>
                      <tr className="text-left border-b border-border">
                        <th className="py-2 pr-3 font-medium">Komponente</th>
                        <th className="py-2 pr-3 font-medium">Lizenz</th>
                        <th className="py-2 pr-3 font-medium">Zweck</th>
                      </tr>
                    </thead>
                    <tbody>
                      {grp.items.map((p) => (
                        <tr key={p.name} className="border-b border-border/50">
                          <td className="py-2 pr-3">
                            <a
                              href={p.url}
                              target="_blank"
                              rel="noopener noreferrer nofollow"
                              className="text-primary hover:underline"
                            >
                              {p.name}
                            </a>
                          </td>
                          <td className="py-2 pr-3">
                            <Badge variant="outline" className="font-mono text-[10px]">{p.license}</Badge>
                          </td>
                          <td className="py-2 pr-3 text-muted-foreground">{p.purpose}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
          </div>

          <p className="text-xs text-muted-foreground pt-2">
            Diese Liste ist nicht abschließend; transitive Abhängigkeiten sind über die
            jeweiligen Paket-Repositories einsehbar. Anfragen zu vollständigen
            Lizenz-Manifesten (SBOM) richten Sie bitte an den Betreiber dieser Instanz.
          </p>
        </Card>

        <Card className="p-6 space-y-3">
          <h2 className="font-semibold text-lg">3. Datenschutz & Drittanbieter</h2>
          <p className="text-sm text-muted-foreground">
            Details zur Verarbeitung personenbezogener Daten, eingesetzten Auftragsverarbeitern
            (u. a. Managed-Cloud-Backend, Stripe, Telefonie- und KI-Anbieter) sowie zu
            Drittlandtransfers finden Sie in der Datenschutzerklärung des Betreibers dieser Instanz.
          </p>
        </Card>

        <footer className="text-xs text-muted-foreground text-center pt-4">
          Anwendungsversion: <span className="font-mono">v{APP_VERSION}</span>
        </footer>
      </div>
    </div>
  );
}
