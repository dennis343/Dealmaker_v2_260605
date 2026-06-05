import { useState, useEffect } from "react";
import {
  Check, Minus, Zap, Users, Building2, ArrowRight,
  Shield, Star, Info, ChevronDown, ChevronUp, Loader2,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { MarketingAnalyticsAddonCards } from "@/components/MarketingAnalyticsAddonCards";
import { LiveCallCoachAddonCards, OfflineCoachingAddonCards } from "@/components/CallCoachAddonCards";
import { ConfirmDialog } from "@/components/ConfirmDialog";

/* ─── Brand tokens ─── */
const navy = "#0B1525";
const gold = "#C9952A";
const goldL = "#C9952A22";
const goldM = "#C9952A44";

export type PlanId = "starter" | "pro" | "scale" | "enterprise";
export type Billing = "monthly" | "annual";

type Item = { text: string; ok: true | false | "partial"; note?: string };
type Section = { title: string; items: Item[] };
type Plan = {
  id: PlanId;
  name: string;
  desc: string;
  priceMonthly: number | null;
  priceAnnual: number | null;
  setupFee: number | null;
  badge: string | null;
  featured: boolean;
  userLimit: string;
  aiTokens: string | null;
  customFields: string;
  cta: string;
  enterprise: boolean;
  rank: number; // for upgrade/downgrade detection
  sections: Section[];
};

const PLANS: Plan[] = [
  {
    id: "starter", name: "Starter",
    desc: "Für Einzelanwender. Solides CRM-Fundament ohne Telefonie.",
    priceMonthly: 100, priceAnnual: 85, setupFee: 500,
    badge: null, featured: false, userLimit: "1 User", aiTokens: null,
    customFields: "10", cta: "Starter wählen", enterprise: false, rank: 1,
    sections: [
      { title: "CRM & Grundfunktionen", items: [
        { text: "Pipeline, Leads, Kontakte, Aufgaben", ok: true },
        { text: "Termine & Kalender · Calendly-Integration", ok: true },
        { text: "10 Custom-Felder", ok: true },
        { text: "Import / Export (CSV, Excel)", ok: true },
        { text: "Übergabe an Mobiltelefon aus Kontaktfeld", ok: true },
        { text: "Globale Suche & Aufgaben-Wiedervorlagen", ok: true },
        { text: "Basis-Dashboard · DSGVO-konform · mobil nutzbar", ok: true },
      ]},
      { title: "Telefonie & Add-ons", items: [
        { text: "Power Dialer", ok: false, note: "Im Starter nicht enthalten. Ab Pro inklusive." },
        { text: "Live Call Coach (Modul 2A)", ok: false, note: "Separat zubuchbar. Pauschal Basis €300 · Erweitert €600 · Voll €1000 pro Monat für 5 User. Ab User 6: +€60 / +€120 / +€200." },
        { text: "Offline Coaching (Modul 2B)", ok: false, note: "Separat zubuchbar. Pauschal Basis €300 · Erweitert €600 · Voll €1000 pro Monat für 5 User. Ab User 6: +€60 / +€120 / +€200." },
        { text: "Marketing Analytics (Modul 1)", ok: false, note: "Separat zubuchbar. Pauschal Basis €300 · Erweitert €600 · Voll €1000 pro Monat für 5 User. Ab User 6: +€60 / +€120 / +€200." },
        { text: "API & Webhooks", ok: false, note: "Im Starter nicht enthalten. Ab Pro inklusive." },
        { text: "Backoffice-User (Verwaltung)", ok: false, note: "Im Starter und Pro nicht enthalten. Ab Scale: 2 kostenlos, danach 25 % des Tarifpreises." },
      ]},
    ],
  },
  {
    id: "pro", name: "Pro",
    desc: "Für Teams bis 7 Personen. Power Dialer, Phasen-Automationen, Live-Skripte und volle Admin-Konsole.",
    priceMonthly: 250, priceAnnual: 212, setupFee: 2000,
    badge: "Empfohlen", featured: true, userLimit: "2–7 User",
    aiTokens: "€50 KI-Token / User / Mo.", customFields: "50",
    cta: "Pro wählen", enterprise: false, rank: 2,
    sections: [
      { title: "CRM & Grundfunktionen", items: [
        { text: "Alles aus Starter", ok: true },
        { text: "50 Custom-Felder", ok: true },
        { text: "Phasen-Automationen (E-Mail, Tasks, Video-Links)", ok: true },
        { text: "Lead-Routing & Aufnahme-Regeln", ok: true },
        { text: "Globale Suche, Reporting & Sales-Controlling", ok: true },
      ]},
      { title: "Telefonie & Skripte", items: [
        { text: "Power Dialer mit zentraler Org-Rufnummer", ok: true },
        { text: "Übergabe an Mobiltelefon", ok: true },
        { text: "Live-Skripte mit Teleprompter im Anruf", ok: true },
        { text: "Smart-Skript-Paste: KI zerlegt Rohtext in Sektionen", ok: true },
        { text: "Anruf-Audit & Blockierte Anrufe (Admin)", ok: true },
      ]},
      { title: "Admin-Konsole", items: [
        { text: "Klappbare Sammel-Navigation (Telefonie & Calls, Integrationen, Betrieb)", ok: true },
        { text: "Organisations-Profil (Branche, Hauptthema, Tonalität)", ok: true, note: "Nur Super Admin. Steuert Tonalität & Kontext der KI-Funktionen." },
        { text: "Pro Funktion zuschaltbarer KI-Kontext (Smart-Paste, Skript, Coaching, Call-Notizen)", ok: true },
        { text: "Benutzer, Rollen, Geräte & Teams", ok: true },
        { text: "API & Webhooks · Audit-Logs", ok: true },
        { text: "Tarif & Add-ons verwalten (Marketing Analytics, Live Coach, Offline Coaching)", ok: true },
        { text: "Backoffice-User (Verwaltung)", ok: false, note: "Erst ab Scale verfügbar." },
      ]},
      { title: "Module (separat buchbar, doppelte Preise)", items: [
        { text: "Modul 1 · Marketing Analytics — Basis €300 / Erweitert €600 / Voll €1000 pro Monat (5 User)", ok: "partial", note: "Ab User 6: +€60 / +€120 / +€200. Karten unten." },
        { text: "Modul 2A · Live Call Coach — Basis €300 / Erweitert €600 / Voll €1000 pro Monat (5 User)", ok: "partial", note: "Echtzeit-Hinweise im laufenden Anruf. Karten unten." },
        { text: "Modul 2B · Offline Coaching — Basis €300 / Erweitert €600 / Voll €1000 pro Monat (5 User)", ok: "partial", note: "Aufzeichnung, Transkript, Reports nach dem Anruf. Karten unten." },
      ]},
    ],
  },
  {
    id: "scale", name: "Scale",
    desc: "Ab 8 User. Multi-Team, Backoffice-Verwaltungsrollen, volle Admin-Konsole und Forecasting.",
    priceMonthly: 400, priceAnnual: 340, setupFee: 3500,
    badge: null, featured: false, userLimit: "Ab 8 User",
    aiTokens: "€100 KI-Token / User / Mo.", customFields: "500",
    cta: "Scale wählen", enterprise: false, rank: 3,
    sections: [
      { title: "CRM & Grundfunktionen", items: [
        { text: "Alles aus Pro", ok: true },
        { text: "500 Custom-Felder", ok: true },
        { text: "Multi-Team & Abteilungen · Team-Lead-Sichten", ok: true },
        { text: "Erweiterte Forecasting-KI", ok: true },
      ]},
      { title: "Admin-Konsole (Vollausbau)", items: [
        { text: "Organisations-Profil mit Onboarding-Wizard & Tonalitäts-Profil", ok: true },
        { text: "Pro KI-Funktion einzeln zuschaltbarer Org-Kontext", ok: true },
        { text: "Telefonie-Audit, Aufnahme-Regeln & Compliance", ok: true },
        { text: "Modulüberwachung & Performance-Monitor", ok: true },
        { text: "Geräteverwaltung · Priority-Support SLA", ok: true },
      ]},
      { title: "Backoffice-User (Verwaltungsrollen)", items: [
        { text: "2 Backoffice-User kostenlos inklusive", ok: true },
        { text: "Weitere Backoffice-User: 25 % des Tarif-Preises", ok: "partial" },
      ]},
      { title: "Module (separat buchbar, doppelte Preise)", items: [
        { text: "Modul 1 · Marketing Analytics — Basis €300 / Erweitert €600 / Voll €1000 pro Monat (5 User)", ok: "partial", note: "Ab User 6: +€60 / +€120 / +€200. Karten unten." },
        { text: "Modul 2A · Live Call Coach — Basis €300 / Erweitert €600 / Voll €1000 pro Monat (5 User)", ok: "partial", note: "Echtzeit-Hinweise im laufenden Anruf. Karten unten." },
        { text: "Modul 2B · Offline Coaching — Basis €300 / Erweitert €600 / Voll €1000 pro Monat (5 User)", ok: "partial", note: "Aufzeichnung, Transkript, Reports nach dem Anruf. Karten unten." },
      ]},
    ],
  },
  {
    id: "enterprise", name: "Enterprise",
    desc: "Für große Organisationen. Individuelle SLA, White-Label, SSO und dedizierter Support.",
    priceMonthly: null, priceAnnual: null, setupFee: null,
    badge: null, featured: false, userLimit: "Ab 25 User",
    aiTokens: "Custom", customFields: "Unbegrenzt",
    cta: "Kontakt aufnehmen", enterprise: true, rank: 4,
    sections: [
      { title: "Alles aus Scale, plus:", items: [
        { text: "Unbegrenzte Custom-Felder", ok: true },
        { text: "Module 1, 2A & 2B im Paket verhandelbar", ok: true },
        { text: "Dedizierter Customer Success Manager", ok: true },
        { text: "AVV – DSGVO Auftragsverarbeitung", ok: true },
        { text: "99,9 % Uptime-SLA (vertraglich)", ok: true },
        { text: "SSO (Architektur vorbereitet)", ok: true },
        { text: "White-Label & Custom-Branding", ok: true },
        { text: "Custom Integrationen", ok: true },
        { text: "Volumenrabatte ab 50 User", ok: true },
        { text: "Backoffice-User individuell vereinbart", ok: true },
        { text: "On-Premise-Prüfung auf Anfrage", ok: "partial" },
      ]},
    ],
  },
];

const RANK: Record<PlanId, number> = { starter: 1, pro: 2, scale: 3, enterprise: 4 };

function FeatureItem({ item }: { item: Item }) {
  const [tip, setTip] = useState(false);
  return (
    <li className="flex items-start gap-2 py-1 relative">
      {item.ok === true && <Check size={14} className="mt-0.5 shrink-0 text-green-600" />}
      {item.ok === false && <Minus size={14} className="mt-0.5 shrink-0 text-gray-300" />}
      {item.ok === "partial" && (
        <span className="mt-0.5 shrink-0 text-xs font-bold leading-none" style={{ color: gold }}>◑</span>
      )}
      <span className={`text-sm leading-snug ${item.ok === false ? "text-gray-400" : item.ok === "partial" ? "text-gray-500" : "text-gray-700"}`}>
        {item.text}
        {item.note && (
          <button onClick={() => setTip(!tip)} className="ml-1 inline-flex items-center" style={{ color: gold }} aria-label="Info">
            <Info size={11} />
          </button>
        )}
      </span>
      {item.note && tip && (
        <span className="absolute z-10 left-6 top-6 text-xs text-white rounded-lg px-3 py-2 max-w-xs shadow-lg" style={{ background: navy }}>
          {item.note}
        </span>
      )}
    </li>
  );
}

function PlanCard({
  plan, annual, currentPlan, currentBilling, busy, onSelect,
}: {
  plan: Plan; annual: boolean;
  currentPlan: PlanId | null; currentBilling: Billing | null;
  busy: boolean;
  onSelect: (id: PlanId) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const displayPrice = annual ? plan.priceAnnual : plan.priceMonthly;
  const isCurrent = currentPlan === plan.id && (currentBilling ?? "annual") === (annual ? "annual" : "monthly");
  const isCurrentPlanDifferentBilling = currentPlan === plan.id && !isCurrent;

  let actionLabel = plan.cta;
  let actionKind: "upgrade" | "downgrade" | "billing_change" | "initial" | "current" = "initial";
  if (currentPlan) {
    if (isCurrent) { actionLabel = "Aktueller Tarif"; actionKind = "current"; }
    else if (isCurrentPlanDifferentBilling) { actionLabel = annual ? "Auf jährlich wechseln" : "Auf monatlich wechseln"; actionKind = "billing_change"; }
    else if (RANK[plan.id] > RANK[currentPlan]) { actionLabel = "Upgrade anfragen"; actionKind = "upgrade"; }
    else { actionLabel = "Downgrade anfragen"; actionKind = "downgrade"; }
  }

  return (
    <div
      className="relative flex flex-col rounded-2xl overflow-hidden transition-shadow duration-200 hover:shadow-xl"
      style={{
        border: isCurrent ? `2px solid ${navy}` : plan.featured ? `2px solid ${gold}` : "1.5px solid #e5e7eb",
        background: plan.featured ? `linear-gradient(160deg, #fff 80%, ${goldL} 100%)` : "#fff",
        boxShadow: plan.featured ? `0 8px 32px ${goldL}` : "0 2px 8px rgba(0,0,0,0.06)",
      }}
    >
      {(plan.badge || isCurrent) && (
        <div className="absolute top-0 right-0 text-xs font-semibold px-3 py-1 rounded-bl-xl"
          style={{ background: isCurrent ? navy : gold, color: "#fff" }}>
          {isCurrent ? "Aktiv" : plan.badge}
        </div>
      )}

      <div className="p-5 sm:p-6 flex flex-col flex-1">
        <div className="mb-4">
          <h3 className="text-lg font-semibold mb-1" style={{ color: navy }}>{plan.name}</h3>
          <p className="text-sm text-gray-500 leading-snug">{plan.desc}</p>
        </div>

        {plan.enterprise ? (
          <div className="mb-4">
            <div className="text-3xl font-bold" style={{ color: navy }}>Individuell</div>
            <div className="text-xs text-gray-400 mt-1">Angebot auf Anfrage</div>
          </div>
        ) : (
          <div className="mb-4">
            <div className="flex items-end gap-1 flex-wrap">
              <span className="text-3xl sm:text-4xl font-bold" style={{ color: navy }}>€{displayPrice}</span>
              <span className="text-sm text-gray-500 mb-1">/ User / Mo.</span>
            </div>
            <div className="text-xs text-gray-500">
              {annual ? `Jährlich · € ${(displayPrice ?? 0) * 12} / User / Jahr` : `Monatlich · jährlich 15 % günstiger`}
            </div>
            <div className="mt-2 flex items-center gap-2 flex-wrap">
              <span className="text-xs font-medium px-2 py-0.5 rounded-full border"
                style={{ color: navy, borderColor: `${navy}33`, background: `${navy}08` }}>
                <Users size={10} className="inline mr-1" />{plan.userLimit}
              </span>
              {plan.aiTokens && (
                <span className="text-xs font-medium px-2 py-0.5 rounded-full border"
                  style={{ color: gold, borderColor: goldM, background: goldL }}>
                  <Zap size={10} className="inline mr-1" />{plan.aiTokens}
                </span>
              )}
            </div>
          </div>
        )}

        {!plan.enterprise && plan.setupFee != null && (
          <div className="text-xs rounded-lg px-3 py-2 mb-4 flex items-start gap-2"
            style={{ background: `${navy}08`, borderLeft: `3px solid ${navy}33` }}>
            <Shield size={12} className="mt-0.5 shrink-0" style={{ color: navy }} />
            <span style={{ color: navy }}>
              <span className="font-medium">Einmalige Setup-Gebühr: €{plan.setupFee.toLocaleString("de-DE")}</span>
              <span className="text-gray-500"> · Wird beim Upgrade vollständig angerechnet</span>
            </span>
          </div>
        )}

        <button
          onClick={() => onSelect(plan.id)}
          disabled={busy || actionKind === "current"}
          className="w-full py-3 px-4 rounded-xl text-sm font-semibold transition-all duration-150 active:scale-95 flex items-center justify-center gap-2 mb-4 disabled:opacity-60 disabled:cursor-not-allowed"
          style={
            actionKind === "current"
              ? { background: `${navy}14`, color: navy }
              : plan.featured
              ? { background: gold, color: "#fff" }
              : plan.enterprise
              ? { background: navy, color: "#fff" }
              : { background: `${navy}10`, color: navy }
          }
        >
          {busy ? <Loader2 size={15} className="animate-spin" /> : null}
          {actionLabel}
          {actionKind !== "current" && !busy && <ArrowRight size={15} />}
        </button>

        <button
          onClick={() => setExpanded(!expanded)}
          className="flex items-center gap-1 text-xs text-gray-500 hover:text-gray-700 mb-2 transition-colors"
        >
          {expanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
          {expanded ? "Features ausblenden" : "Alle Features anzeigen"}
        </button>

        {expanded && (
          <div className="flex flex-col gap-4 flex-1">
            {plan.sections.map((section, si) => (
              <div key={si}>
                <div className="text-xs font-semibold uppercase tracking-wider mb-1.5" style={{ color: `${navy}99` }}>
                  {section.title}
                </div>
                <ul className="space-y-0.5">
                  {section.items.map((item, ii) => <FeatureItem key={ii} item={item} />)}
                </ul>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function InfoNote({ icon: Icon, title, color, children }: { icon: any; title: string; color: string; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl p-5 sm:p-6 flex gap-4 items-start"
      style={{ background: `${color}0d`, border: `1.5px solid ${color}22` }}>
      <div className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5" style={{ background: `${color}22` }}>
        <Icon size={16} style={{ color }} />
      </div>
      <div>
        <div className="font-semibold text-sm mb-1" style={{ color }}>{title}</div>
        <div className="text-sm text-gray-600 leading-relaxed">{children}</div>
      </div>
    </div>
  );
}

/**
 * ClarityBlock — bewusst literal und vorhersagbar strukturiert.
 * Ein Schritt pro Zeile, eine Information pro Spalte, keine Metaphern.
 * Hilft Menschen, die wortwörtliche, eindeutige Information bevorzugen.
 */
function ClarityBlock() {
  const steps = [
    { n: "1.", t: "Tarif wählen", d: "Starter, Pro, Scale oder Enterprise. Du zahlst pro User und Monat." },
    { n: "2.", t: "Abrechnungs-Rhythmus wählen", d: "Jährlich = 15 % günstiger. Monatlich = 30 Tage kündbar." },
    { n: "3.", t: "Setup einmalig", d: "Starter €500 · Pro €2.000 · Scale €3.500. Wird beim Upgrade voll angerechnet." },
    { n: "4.", t: "Module optional zubuchen", d: "Modul 1 (Marketing), 2A (Live Coach), 2B (Offline Coaching). Jedes Modul ist einzeln buchbar und einzeln kündbar." },
  ];
  const modules = [
    { code: "Modul 1", name: "Marketing Analytics", what: "Kampagnen, Quellen, Attribution. Auswertung im Marketing-Bereich." },
    { code: "Modul 2A", name: "Live Call Coach", what: "Hinweise während des Anrufs in Echtzeit. Live Signal Engine." },
    { code: "Modul 2B", name: "Offline Coaching", what: "Aufzeichnung, Transkript, Coaching-Report nach dem Anruf." },
  ];
  return (
    <div className="max-w-6xl mx-auto mb-8 rounded-2xl p-5 sm:p-7"
      style={{ background: "#fff", border: `1.5px solid ${navy}22` }}>
      <div className="flex items-center gap-2 mb-1">
        <Info size={16} style={{ color: navy }} />
        <h2 className="text-base sm:text-lg font-semibold" style={{ color: navy }}>
          So funktioniert die Abrechnung — Schritt für Schritt
        </h2>
      </div>
      <p className="text-sm text-gray-500 mb-5">
        Jeder Schritt ist einzeln. Du kannst jeden Schritt jederzeit ändern oder beenden.
      </p>

      <ol className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-6">
        {steps.map((s) => (
          <li key={s.n} className="rounded-xl p-4" style={{ background: `${navy}06`, border: `1px solid ${navy}14` }}>
            <div className="flex items-start gap-2">
              <span className="text-base font-bold shrink-0" style={{ color: gold }}>{s.n}</span>
              <div>
                <div className="font-semibold text-sm" style={{ color: navy }}>{s.t}</div>
                <div className="text-sm text-gray-600 mt-0.5">{s.d}</div>
              </div>
            </div>
          </li>
        ))}
      </ol>

      <div className="text-xs font-semibold uppercase tracking-wider mb-2" style={{ color: `${navy}99` }}>
        Preise auf einen Blick (alle Module gleich aufgebaut)
      </div>
      <div className="overflow-x-auto -mx-2 sm:mx-0 mb-4">
        <table className="w-full text-sm border-collapse">
          <thead>
            <tr style={{ background: `${navy}08` }}>
              <th className="text-left p-2 font-semibold" style={{ color: navy }}>Modul</th>
              <th className="text-left p-2 font-semibold" style={{ color: navy }}>Basis</th>
              <th className="text-left p-2 font-semibold" style={{ color: navy }}>Erweitert</th>
              <th className="text-left p-2 font-semibold" style={{ color: navy }}>Voll</th>
            </tr>
          </thead>
          <tbody>
            {modules.map((m) => (
              <tr key={m.code} className="border-t" style={{ borderColor: `${navy}14` }}>
                <td className="p-2 align-top">
                  <div className="font-semibold" style={{ color: navy }}>{m.code}</div>
                  <div className="text-xs text-gray-500">{m.name}</div>
                  <div className="text-xs text-gray-500 mt-0.5">{m.what}</div>
                </td>
                <td className="p-2 align-top">
                  <div className="font-semibold" style={{ color: navy }}>€300 / Monat</div>
                  <div className="text-xs text-gray-500">für 5 User · +€60 ab User 6</div>
                </td>
                <td className="p-2 align-top">
                  <div className="font-semibold" style={{ color: navy }}>€600 / Monat</div>
                  <div className="text-xs text-gray-500">für 5 User · +€120 ab User 6</div>
                </td>
                <td className="p-2 align-top">
                  <div className="font-semibold" style={{ color: navy }}>€1000 / Monat</div>
                  <div className="text-xs text-gray-500">für 5 User · +€200 ab User 6</div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
        <div className="rounded-lg p-3" style={{ background: `${gold}10`, border: `1px solid ${goldM}` }}>
          <div className="font-semibold mb-1" style={{ color: navy }}>Was passiert, wenn du kündigst?</div>
          <div className="text-gray-600">
            Der Tarif oder das Modul läuft bis zum Ende des bezahlten Zeitraums weiter. Danach wird es deaktiviert.
            Es entsteht keine weitere Rechnung. Daten bleiben gemäß DSGVO erhalten und werden nach Ablauf der Aufbewahrungsfrist gelöscht.
          </div>
        </div>
        <div className="rounded-lg p-3" style={{ background: `${navy}06`, border: `1px solid ${navy}22` }}>
          <div className="font-semibold mb-1" style={{ color: navy }}>Was passiert, wenn du wechselst?</div>
          <div className="text-gray-600">
            Upgrade: sofort aktiv, anteilige Berechnung ab heute, Setup-Gebühr wird voll angerechnet.
            Downgrade: sofort aktiv, Funktionen können sofort eingeschränkt werden.
            Module bleiben aktiv und werden separat weiter berechnet.
          </div>
        </div>
      </div>
    </div>
  );
}

export default function CAMPricingPage({ compact = false }: { compact?: boolean }) {
  const { user, membership } = useAuth();
  const [annual, setAnnual] = useState(true);
  const [currentPlan, setCurrentPlan] = useState<PlanId | null>(null);
  const [currentBilling, setCurrentBilling] = useState<Billing | null>(null);
  const [pendingTarget, setPendingTarget] = useState<PlanId | null>(null);
  const [pendingKind, setPendingKind] = useState<"upgrade" | "downgrade" | "billing_change" | "initial">("initial");
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [hasOpenRequest, setHasOpenRequest] = useState(false);
  const [trialEndsAt, setTrialEndsAt] = useState<string | null>(null);
  const [trialStartedAt, setTrialStartedAt] = useState<string | null>(null);
  const [trialDialogOpen, setTrialDialogOpen] = useState(false);
  const [trialBusy, setTrialBusy] = useState(false);
  const [card, setCard] = useState({ holder: "", number: "", brand: "", exp: "", cvc: "" });

  const reload = async () => {
    if (!membership?.organization_id) return;
    await supabase.rpc("expire_scale_trial_if_due", { _org_id: membership.organization_id });
    const { data: org } = await supabase
      .from("organizations")
      .select("current_plan, billing_cycle, trial_started_at, trial_ends_at")
      .eq("id", membership.organization_id)
      .maybeSingle();
    if (org) {
      setCurrentPlan((org.current_plan as PlanId) ?? null);
      setCurrentBilling((org.billing_cycle as Billing) ?? null);
      if (org.billing_cycle) setAnnual(org.billing_cycle === "annual");
      setTrialStartedAt((org as any).trial_started_at ?? null);
      setTrialEndsAt((org as any).trial_ends_at ?? null);
    }
    const { data: req } = await supabase
      .from("plan_change_requests")
      .select("id")
      .eq("organization_id", membership.organization_id)
      .eq("status", "pending")
      .limit(1);
    setHasOpenRequest((req?.length ?? 0) > 0);
  };

  useEffect(() => { reload(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [membership?.organization_id]);

  const trialActive = !!(trialEndsAt && new Date(trialEndsAt).getTime() > Date.now() && trialStartedAt);
  const trialUsed = !!trialStartedAt;
  const detectBrand = (n: string) => {
    const d = n.replace(/\D/g, "");
    if (/^4/.test(d)) return "Visa";
    if (/^(5[1-5]|2[2-7])/.test(d)) return "Mastercard";
    if (/^3[47]/.test(d)) return "Amex";
    return "Card";
  };
  const startTrial = async () => {
    if (!membership?.organization_id) return;
    const digits = card.number.replace(/\D/g, "");
    if (!card.holder.trim() || digits.length < 12 || !/^(0[1-9]|1[0-2])\/\d{2}$/.test(card.exp) || card.cvc.length < 3) {
      toast.error("Bitte alle Kartendaten korrekt eingeben.");
      return;
    }
    setTrialBusy(true);
    const { error } = await supabase.rpc("start_scale_trial", {
      _org_id: membership.organization_id,
      _card_holder: card.holder.trim(),
      _card_brand: detectBrand(digits),
      _card_last4: digits.slice(-4),
      _card_exp: card.exp,
    });
    setTrialBusy(false);
    if (error) {
      toast.error("Trial konnte nicht gestartet werden", { description: error.message });
      return;
    }
    toast.success("Scale-Trial aktiviert", { description: "7 Tage Scale-Funktionen für bis zu 5 Nutzer." });
    setTrialDialogOpen(false);
    setCard({ holder: "", number: "", brand: "", exp: "", cvc: "" });
    await reload();
  };

  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  const handleSelect = (planId: PlanId) => {
    if (planId === "enterprise") {
      setPendingTarget(planId);
      setPendingKind("initial");
      return;
    }
    if (currentPlan && planId === currentPlan && (currentBilling ?? "annual") === (annual ? "annual" : "monthly")) return;
    if (!currentPlan) setPendingKind("initial");
    else if (currentPlan === planId) setPendingKind("billing_change");
    else if (RANK[planId] > RANK[currentPlan]) setPendingKind("upgrade");
    else setPendingKind("downgrade");
    setPendingTarget(planId);
  };

  // Enterprise-Anfrage (alter Flow)
  const submitRequest = async () => {
    if (!pendingTarget || !user || !membership?.organization_id) return;
    setSubmitting(true);
    const { error } = await supabase.from("plan_change_requests").insert({
      organization_id: membership.organization_id,
      requested_by: user.id,
      current_plan: currentPlan,
      current_billing_cycle: currentBilling,
      requested_plan: pendingTarget,
      requested_billing_cycle: annual ? "annual" : "monthly",
      change_kind: pendingKind,
      note: note.trim() || null,
    });
    setSubmitting(false);
    if (error) { toast.error("Anfrage konnte nicht gesendet werden", { description: error.message }); return; }
    toast.success("Anfrage gesendet", { description: "Wir melden uns kurzfristig per E-Mail." });
    setHasOpenRequest(true);
    setPendingTarget(null); setNote("");
  };

  // Direkte Aktivierung: Tarif & Billing-Cycle in DB schreiben.
  const confirmPlanChange = async () => {
    if (!pendingTarget || !membership?.organization_id) return;
    if (pendingTarget === "enterprise") return submitRequest();
    setSubmitting(true);
    const { error } = await supabase
      .from("organizations")
      .update({
        current_plan: pendingTarget,
        billing_cycle: annual ? "annual" : "monthly",
        plan_started_at: currentPlan ? undefined : new Date().toISOString(),
      })
      .eq("id", membership.organization_id);
    setSubmitting(false);
    if (error) {
      toast.error("Tarif konnte nicht aktiviert werden", { description: error.message });
      return;
    }
    toast.success(
      pendingKind === "initial" ? "Tarif aktiviert" :
      pendingKind === "billing_change" ? "Abrechnungszyklus gewechselt" :
      pendingKind === "upgrade" ? "Upgrade aktiviert" :
      "Downgrade aktiviert",
    );
    setPendingTarget(null); setNote("");
    await reload();
  };

  const cancelPlan = async () => {
    if (!membership?.organization_id) return;
    setCancelling(true);
    const { error } = await supabase
      .from("organizations")
      .update({ current_plan: null, billing_cycle: null })
      .eq("id", membership.organization_id);
    setCancelling(false);
    if (error) {
      toast.error("Kündigung fehlgeschlagen", { description: error.message });
      return;
    }
    toast.success("Tarif gekündigt");
    setCancelOpen(false);
    await reload();
  };

  const isEnterprisePending = pendingTarget === "enterprise";
  const dialogTitle = isEnterprisePending ? "Enterprise anfragen"
    : pendingKind === "upgrade" ? "Upgrade aktivieren"
    : pendingKind === "downgrade" ? "Downgrade aktivieren"
    : pendingKind === "billing_change" ? "Abrechnungszyklus wechseln"
    : "Tarif aktivieren";

  return (
    <div className={compact ? "" : "min-h-screen py-10 sm:py-14 px-4"} style={compact ? {} : { background: "#f8f9fb" }}>
      <div className="max-w-6xl mx-auto text-center mb-8 sm:mb-10">
        {!compact && (
          <>
            <div className="inline-flex items-center gap-2 text-xs font-semibold px-4 py-1.5 rounded-full mb-4"
              style={{ background: goldL, color: gold, border: `1px solid ${goldM}` }}>
              <Zap size={12} />
              Lizenz & Preise
            </div>
            <h1 className="text-3xl sm:text-4xl md:text-5xl font-bold mb-3 tracking-tight" style={{ color: navy }}>
              Klare Preise.<br />
              <span style={{ color: gold }}>Du zahlst nur, was du nutzt.</span>
            </h1>
            <p className="text-gray-500 text-base sm:text-lg max-w-2xl mx-auto mb-6">
              Vier Tarife. Drei optionale Module. Eine Setup-Gebühr, die beim Upgrade voll angerechnet wird.
              Keine versteckten Kosten, keine Plattformgebühren, kein Vertrag mit Mindestlaufzeit.
            </p>
          </>
        )}

        {trialActive && trialEndsAt && (
          <div className="max-w-2xl mx-auto mb-5 text-sm rounded-xl px-4 py-3 text-left"
            style={{ background: `${navy}0a`, border: `1px solid ${navy}33`, color: navy }}>
            <strong>Scale-Trial aktiv</strong> · läuft am {new Date(trialEndsAt).toLocaleString("de-DE")} ab.
            Bis zu 5 aktive Nutzer mit vollem Scale-Funktionsumfang. Danach setzen wir den Tarif automatisch zurück.
          </div>
        )}
        {!trialActive && !trialUsed && currentPlan !== "scale" && currentPlan !== "enterprise" && (
          <div className="max-w-2xl mx-auto mb-5 rounded-xl px-4 py-4 text-left flex items-start gap-3"
            style={{ background: goldL, border: `1px solid ${goldM}` }}>
            <Star size={16} className="mt-0.5 shrink-0" style={{ color: gold }} />
            <div className="flex-1">
              <div className="font-semibold text-sm" style={{ color: navy }}>7 Tage Scale gratis testen</div>
              <div className="text-xs text-gray-600 mt-1">
                Voller Scale-Funktionsumfang für bis zu 5 Nutzer · 7 Tage · einmal pro Organisation.
                Kreditkarte erforderlich, da KI-/API-Kosten separat abgerechnet werden.
              </div>
            </div>
            <Button size="sm" onClick={() => setTrialDialogOpen(true)} style={{ background: gold, color: "#fff" }}>
              Trial starten
            </Button>
          </div>
        )}

        {hasOpenRequest && (
          <div className="max-w-2xl mx-auto mb-5 text-sm rounded-xl px-4 py-3 text-left"
            style={{ background: goldL, border: `1px solid ${goldM}`, color: "#7a5a1a" }}>
            Es liegt bereits eine offene Tarif-Anfrage für deine Organisation vor. Du kannst trotzdem eine weitere stellen.
          </div>
        )}

        <div className="inline-flex items-center rounded-xl p-1.5 gap-1"
          style={{ background: "#fff", border: "1.5px solid #e5e7eb" }}>
          <button onClick={() => setAnnual(true)}
            className="flex items-center gap-2 px-4 sm:px-5 py-2 sm:py-2.5 rounded-lg text-sm font-semibold transition-all"
            style={annual ? { background: navy, color: "#fff" } : { color: "#6b7280" }}>
            Jährlich
            <span className="text-[10px] sm:text-xs px-2 py-0.5 rounded-full font-semibold"
              style={annual ? { background: goldM, color: gold } : { background: goldL, color: gold }}>−15 %</span>
          </button>
          <button onClick={() => setAnnual(false)}
            className="px-4 sm:px-5 py-2 sm:py-2.5 rounded-lg text-sm font-semibold transition-all"
            style={!annual ? { background: navy, color: "#fff" } : { color: "#6b7280" }}>
            Monatlich
          </button>
        </div>
      </div>

      <ClarityBlock />

      <div className="max-w-6xl mx-auto mb-3 flex items-center gap-3">
        <div className="h-px flex-1" style={{ background: `${navy}22` }} />
        <span className="text-xs font-semibold uppercase tracking-[0.18em]" style={{ color: navy }}>
          Schritt 1 · Tarif wählen (Core)
        </span>
        <div className="h-px flex-1" style={{ background: `${navy}22` }} />
      </div>
      <div className="max-w-6xl mx-auto grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 sm:gap-5 mb-8">
        {PLANS.map((plan) => (
          <PlanCard key={plan.id} plan={plan} annual={annual}
            currentPlan={currentPlan} currentBilling={currentBilling}
            busy={submitting} onSelect={handleSelect} />
        ))}
      </div>

      <div className="max-w-6xl mx-auto mb-3 flex items-center gap-3">
        <div className="h-px flex-1" style={{ background: `${navy}22` }} />
        <span className="text-xs font-semibold uppercase tracking-[0.18em]" style={{ color: navy }}>
          Schritt 4 · Module optional zubuchen
        </span>
        <div className="h-px flex-1" style={{ background: `${navy}22` }} />
      </div>

      <div className="max-w-6xl mx-auto mb-8">
        <MarketingAnalyticsAddonCards
          basePrice={(() => {
            const plan = PLANS.find(p => p.id === (currentPlan ?? "pro"));
            return annual ? (plan?.priceAnnual ?? null) : (plan?.priceMonthly ?? null);
          })()}
          annual={annual}
          currentPlanId={currentPlan}
        />
      </div>

      <div className="max-w-6xl mx-auto mb-8">
        <LiveCallCoachAddonCards currentPlanId={currentPlan} />
      </div>

      <div className="max-w-6xl mx-auto mb-8">
        <OfflineCoachingAddonCards currentPlanId={currentPlan} />
      </div>



      <div className="max-w-6xl mx-auto space-y-4 sm:space-y-5 mb-8">
        <InfoNote icon={Building2} title="Was sind Backoffice-User?" color={navy}>
          Backoffice-User sind reine <strong>Verwaltungsrollen</strong> (z. B. Assistenz, Buchhaltung, Management-Reporting).
          Sie können CRM-Datensätze lesen und bearbeiten, haben aber{" "}
          <strong>keinen Zugang zu Telefonie, Power Dialer, E-Mail-Versand oder Kundenkommunikation</strong>{" "}
          und keinen Zugriff auf die Live Sales Signal Engine.
          Im Scale-Tarif sind <strong>2 Backoffice-User kostenlos</strong> enthalten. Jeder weitere kostet{" "}
          <strong>25 % des regulären User-Preises</strong> (Scale: €85 jährlich / €100 monatlich pro Backoffice-User).
        </InfoNote>
        <InfoNote icon={Star} title="Setup-Gebühren werden beim Upgrade vollständig angerechnet" color={gold}>
          Wechselst du von Starter (€500 Setup) zu Pro, wird deine Setup-Gebühr in voller Höhe angerechnet —
          du zahlst nur die Differenz von <strong>€1.500</strong>. Beim Upgrade von Pro (€2.000) zu Scale (€3.500)
          gilt dasselbe: <strong>nur €1.500 Aufpreis</strong>. So entstehen keine doppelten Kosten.
        </InfoNote>
        <InfoNote icon={Zap} title="Was bedeuten KI-Token-Budgets?" color={navy}>
          Die <strong>Live Sales Signal Engine</strong> verarbeitet Gespräche in Echtzeit und verbraucht dabei KI-Rechenkapazität (Token).
          Im Pro-Tarif sind <strong>€50 KI-Token pro User und Monat</strong> inklusive, im Scale-Tarif <strong>€100</strong>.
          Das entspricht bei durchschnittlicher Gesprächslänge ca. 200–400 analysierten Calls pro Monat und User.
          Zusätzliche Token können bei Bedarf flexibel hinzugebucht werden.
        </InfoNote>
      </div>

      {currentPlan && (
        <div className="max-w-6xl mx-auto text-center mb-6">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setCancelOpen(true)}
            className="text-destructive border-destructive/30 hover:bg-destructive/5"
          >
            Aktuellen Tarif kündigen
          </Button>
        </div>
      )}

      <div className="max-w-6xl mx-auto text-center">
        <p className="text-xs text-gray-400">
          Alle Preise netto zzgl. gesetzlicher MwSt. · Jährliche Abrechnung im Voraus ·
          Monatliche Abrechnung monatlich kündbar mit 30 Tagen Frist ·{" "}
          <span style={{ color: gold }}>◑</span> Eingeschränkte Feature-Version enthalten ·{" "}
          <strong>Wechsel jederzeit möglich · Enterprise nur per Anfrage.</strong>
        </p>
      </div>

      <Dialog open={!!pendingTarget} onOpenChange={(o) => { if (!o) { setPendingTarget(null); setNote(""); } }}>
        <DialogContent className="max-w-md p-4 sm:p-6">
          <DialogHeader>
            <DialogTitle>{dialogTitle}</DialogTitle>
            <DialogDescription>
              {isEnterprisePending
                ? "Enterprise-Tarife werden individuell kalkuriert. Wir melden uns nach deiner Anfrage."
                : pendingKind === "downgrade"
                ? "Beim Downgrade können Funktionen und Sitzplätze sofort eingeschränkt werden. Add-ons bleiben aktiv und werden separat berechnet."
                : pendingKind === "upgrade"
                ? "Upgrade wird sofort aktiviert und ab heute anteilig abgerechnet. Setup-Gebühren werden auf den neuen Tarif angerechnet."
                : pendingKind === "billing_change"
                ? "Der Abrechnungszyklus wechselt zur nächsten Periode. Bei Wechsel auf jährlich erhältst du 15 % Rabatt."
                : "Tarif wird sofort aktiviert. Du kannst jederzeit wechseln oder kündigen."}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-sm">
            <div className="rounded-lg border p-3 bg-muted/30 space-y-1">
              <div><span className="text-muted-foreground">Aktuell:</span> {currentPlan ? `${currentPlan.toUpperCase()} (${currentBilling ?? "—"})` : "Kein Tarif aktiv"}</div>
              <div><span className="text-muted-foreground">Gewünscht:</span> {pendingTarget?.toUpperCase()} ({annual ? "annual" : "monthly"})</div>
              {!isEnterprisePending && pendingTarget && (() => {
                const p = PLANS.find(pl => pl.id === pendingTarget);
                const price = annual ? p?.priceAnnual : p?.priceMonthly;
                return price ? (
                  <div><span className="text-muted-foreground">Preis:</span> €{price} / User / Monat ({annual ? "jährlich" : "monatlich"})</div>
                ) : null;
              })()}
            </div>
            {isEnterprisePending && (
              <div>
                <label className="text-xs font-medium text-muted-foreground">Notiz (optional)</label>
                <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} placeholder="User-Anzahl, Wunschtermin, Rückfragen …" />
              </div>
            )}
          </div>
          <DialogFooter className="flex-col-reverse sm:flex-row gap-2">
            <Button variant="ghost" onClick={() => { setPendingTarget(null); setNote(""); }} className="w-full sm:w-auto">Abbrechen</Button>
            <Button onClick={confirmPlanChange} disabled={submitting} className="w-full sm:w-auto">
              {submitting && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              {isEnterprisePending ? "Anfrage senden" : "Jetzt aktivieren"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={trialDialogOpen} onOpenChange={(o) => { if (!o) setTrialDialogOpen(false); }}>
        <DialogContent className="max-w-md p-4 sm:p-6">
          <DialogHeader>
            <DialogTitle>Scale-Trial starten</DialogTitle>
            <DialogDescription>
              7 Tage voller Zugriff auf den Scale-Tarif für bis zu 5 aktive Nutzer.
              Die Karte wird hinterlegt, weil KI- und API-Kosten während des Trials separat abgerechnet werden.
              Wir speichern nur Inhaber, Marke, Ablauf und die letzten 4 Stellen.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-sm">
            <div>
              <Label className="text-xs">Karteninhaber</Label>
              <Input value={card.holder} onChange={(e) => setCard({ ...card, holder: e.target.value })} placeholder="Max Mustermann" />
            </div>
            <div>
              <Label className="text-xs">Kartennummer</Label>
              <Input value={card.number} inputMode="numeric" maxLength={19}
                onChange={(e) => setCard({ ...card, number: e.target.value.replace(/[^\d ]/g, "") })}
                placeholder="4242 4242 4242 4242" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">Ablauf (MM/JJ)</Label>
                <Input value={card.exp} maxLength={5}
                  onChange={(e) => {
                    let v = e.target.value.replace(/[^\d]/g, "").slice(0, 4);
                    if (v.length >= 3) v = v.slice(0, 2) + "/" + v.slice(2);
                    setCard({ ...card, exp: v });
                  }}
                  placeholder="08/27" />
              </div>
              <div>
                <Label className="text-xs">CVC</Label>
                <Input value={card.cvc} inputMode="numeric" maxLength={4}
                  onChange={(e) => setCard({ ...card, cvc: e.target.value.replace(/\D/g, "") })}
                  placeholder="123" />
              </div>
            </div>
            <p className="text-[11px] text-muted-foreground leading-relaxed">
              Mit dem Start bestätigst du, dass nach 7 Tagen automatisch dein vorheriger Tarif (oder „kein Tarif") wieder aktiv wird,
              sofern kein Upgrade erfolgt. Trial pro Organisation einmalig möglich.
            </p>
          </div>
          <DialogFooter className="flex-col-reverse sm:flex-row gap-2">
            <Button variant="ghost" onClick={() => setTrialDialogOpen(false)} className="w-full sm:w-auto">Abbrechen</Button>
            <Button onClick={startTrial} disabled={trialBusy} className="w-full sm:w-auto" style={{ background: gold, color: "#fff" }}>
              {trialBusy && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              7-Tage-Trial starten
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={cancelOpen}
        onOpenChange={setCancelOpen}
        title="Tarif wirklich kündigen?"
        description={
          <>
            Du kündigst <strong>{currentPlan ? currentPlan.toUpperCase() : "deinen Tarif"}</strong>.
            Alle kostenpflichtigen Features (Power Dialer, KI-Token, Add-ons) werden nach Ablauf der Periode deaktiviert.
            Add-ons müssen separat gekündigt werden.
          </>
        }
        confirmLabel="Ja, kündigen"
        destructive
        busy={cancelling}
        onConfirm={cancelPlan}
      />
    </div>
  );
}
