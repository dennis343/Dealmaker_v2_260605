// Variantenpaket für die Einwand-Wissensbasis.
// Importiert eine kuratierte Sammlung Einwand-Karten mit jeweils mehreren
// Antwort-Varianten ("Frames"), abgestimmt auf die 8 Standard-Kaufmotive.
// Duplikate werden über Trigger-Phrase + Objection-Type erkannt und übersprungen.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

type ObjectionType =
  | "preis" | "timing" | "vertrauen" | "intern" | "bedarf"
  | "wettbewerb" | "discovery" | "abschluss" | "sonstiges";

type SeedEntry = {
  objection_type: ObjectionType;
  trigger_phrases: string[];
  // Jede Antwort ist mit dem Frame-Label versehen, damit der Verkäufer
  // im Live-Coaching erkennt, welcher Hebel gerade genutzt wird, und nicht
  // bei jeder Einwandwiederholung dieselbe Variante hört.
  responses: string[];
};

const PACK: SeedEntry[] = [
  // ─── PREIS ──────────────────────────────────────────────────────────
  {
    objection_type: "preis",
    trigger_phrases: ["zu teuer", "viel geld", "kostet zuviel", "preislich schwierig", "nicht im budget"],
    responses: [
      "Wert-Frame: Verstehe — lassen Sie uns das pro Monat / pro Fall rechnen. Auf den Einzelfall heruntergebrochen sprechen wir über X € bei einem Ergebnis von Y €. Wo ist der Bruch in der Rechnung?",
      "Opportunitätskosten-Frame: Was kostet es Sie aktuell pro Monat, dass dieses Problem ungelöst bleibt? Wenn die Antwort höher ist als unser Preis, ist Nichtstun die teurere Option.",
      "Risikoumkehr-Frame: Wir können das Risiko auf unsere Seite ziehen — Pilot über 60 Tage mit klaren Erfolgskriterien. Wenn die Kriterien nicht erreicht sind, hören wir auf. Wäre das ein Weg?",
      "Vergleichs-Frame: Im Vergleich womit ist es zu teuer — mit nichts tun, mit Inhouse, oder mit Anbieter X? Je nach Antwort sieht die Rechnung sehr unterschiedlich aus.",
      "Premium-Frame (Status-Motiv): Sie haben recht, wir sind nicht das günstigste Angebot. Wir sind das mit den klarsten Ergebnissen. Wer in Ihrer Branche arbeitet sonst noch in dieser Liga?",
    ],
  },
  {
    objection_type: "preis",
    trigger_phrases: ["rabatt", "billiger", "preisnachlass", "günstiger geht nicht"],
    responses: [
      "Wert-Frame: Wir reden nicht über Rabatt, wir reden über Wert. Welcher Teil des Ergebnisses ist Ihnen aktuell unklar?",
      "Tausch-Frame: Rabatt funktioniert bei uns nur gegen Gegenleistung — z. B. längere Laufzeit, Referenz, schnellerer Start. Was davon wäre für Sie ok?",
      "Konsequenz-Frame: Wenn ich jetzt Rabatt gebe, untergrabe ich genau die Verbindlichkeit, die Sie als Kunde von uns erwarten. Lassen Sie uns lieber den Umfang anpassen.",
    ],
  },

  // ─── TIMING ─────────────────────────────────────────────────────────
  {
    objection_type: "timing",
    trigger_phrases: ["nicht der richtige zeitpunkt", "später", "nächstes quartal", "jetzt zu viel los", "kommen wir noch drauf zurück"],
    responses: [
      "Konsequenz-Frame: Verstehe. Was passiert in 3 oder 6 Monaten, wenn dieses Thema unverändert bleibt — wird es leichter oder teurer?",
      "Window-Frame: Genau weil jetzt viel los ist, lohnt sich der Start — Sie verlieren jeden Tag X. Bis Sie 'Ruhe' haben, ist das Fenster zu.",
      "Mini-Step-Frame: Wir starten klein. Setup und Datenimport laufen, bevor Sie eigenes Team binden müssen. Sichtbarer Aufwand für Sie kommt erst, wenn der Wert da ist.",
      "Parallel-Frame: Sie müssen Projekt X nicht abschließen, bevor wir starten — wir können parallel beginnen und den Übergang sauber takten.",
    ],
  },

  // ─── VERTRAUEN / RISIKO ────────────────────────────────────────────
  {
    objection_type: "vertrauen",
    trigger_phrases: ["noch nie gehört", "kenne ich nicht", "skeptisch", "wer sagt mir, dass das klappt", "neu für uns"],
    responses: [
      "Beweis-Frame: 2 Referenzen direkt aus Ihrer Branche/Größe — ich verbinde Sie persönlich. Wer sollte mit Ihnen mit am Tisch sitzen, wenn die anrufen?",
      "Pilot-Frame: 60-Tage-Pilot mit klaren Erfolgskriterien und einem klaren Ausstiegspunkt. Sie tragen kein offenes Risiko.",
      "Garantie-Frame: Wenn Kriterium X bis Tag Y nicht erreicht ist, läuft Z (Geld zurück / verlängerter Service). Konkret und schriftlich.",
      "Transparenz-Frame: Sie bekommen wöchentlich einen 1-Seiter mit Aktivitäten, Zahlen und Risiken. Es gibt keinen Punkt, an dem Sie raten müssen, wo wir stehen.",
    ],
  },

  // ─── INTERN / AUTORITÄT ────────────────────────────────────────────
  {
    objection_type: "intern",
    trigger_phrases: ["muss ich besprechen", "chef entscheidet", "geschäftsführung", "team muss zustimmen", "nicht allein"],
    responses: [
      "Champion-Frame: Verstehe — wer müsste außer Ihnen mit am Tisch sein, damit das durchgeht? Lassen Sie uns gemeinsam vorbereiten, was die Person hören muss.",
      "1-Seiter-Frame: Ich baue Ihnen ein 1-seitiges Memo: Zahlen, Risiken, Quick Win, Frist. Sie müssen nichts erklären, nur freigeben.",
      "Entscheider-Termin-Frame: Wir setzen direkt einen 20-Minuten-Termin mit Ihnen + Entscheider. Dann fällt die Schleife weg. Donnerstag oder Freitag?",
    ],
  },

  // ─── BEDARF / PRIORITÄT ────────────────────────────────────────────
  {
    objection_type: "bedarf",
    trigger_phrases: ["kein bedarf", "läuft doch", "haben wir im griff", "keine priorität", "andere baustellen"],
    responses: [
      "Diagnostik-Frame: Wir messen, bevor wir verkaufen — 30-Minuten-Snapshot. Wenn da nichts liegt, sind wir raus. Wenn was liegt, haben Sie eine Entscheidungsgrundlage.",
      "Konsequenz-Frame: Was bleibt heute liegen, weil das ungelöst ist — Umsatz, Zeit, Risiko? Wo sehen Sie selbst den größten Hebel?",
      "Hebel-Frame: In den ersten 30 Tagen machen wir genau einen Hebel sichtbar — typischerweise X bei Kunden Ihrer Größe. Wenn das nicht 5-stellig wirkt, lohnt es sich für Sie nicht.",
    ],
  },

  // ─── WETTBEWERB ────────────────────────────────────────────────────
  {
    objection_type: "wettbewerb",
    trigger_phrases: ["haben wir mit anbieter", "vergleichen mit", "alternative", "konkurrenz nutzt", "andere lösung"],
    responses: [
      "Differenz-Frame: Anbieter X ist stark in A. Für Ihr Szenario (B) sind wir präziser, weil … — alles andere reden wir nicht schlecht.",
      "Use-Case-Frame: Wo genau spüren Sie heute, dass die jetzige Lösung Sie ausbremst? Genau dort haben wir den deutlichsten Unterschied.",
      "Wechsel-Frame: Wechsel-Risiko adressieren wir direkt: Migration, Datenübernahme und Parallelbetrieb für 30 Tage. Sie haben jederzeit Rückfallpfad.",
    ],
  },

  // ─── DISCOVERY-VERTIEFUNG ──────────────────────────────────────────
  {
    objection_type: "discovery",
    trigger_phrases: ["passt nicht", "ist nichts für uns", "kein interesse", "brauchen wir nicht"],
    responses: [
      "Echo-Frame: Wenn Sie 'passt nicht' sagen — worauf genau bezieht sich das? Preis, Timing, Format, Inhalt? Damit ich nicht im Nebel raten muss.",
      "Negativ-Frame: Was müsste anders sein, damit es für Sie überhaupt ein Thema wäre? Wenn die Antwort 'nichts' ist, sind wir hier sauber durch.",
      "Spiegel-Frame: Sie sagen 'kein Interesse' — ich höre eher 'ich habe heute keine Zeit'. Was stimmt?",
    ],
  },

  // ─── ABSCHLUSS ─────────────────────────────────────────────────────
  {
    objection_type: "abschluss",
    trigger_phrases: ["ich überlege", "muss drüber schlafen", "melde mich", "kommen drauf zurück"],
    responses: [
      "Alternativfrage-Frame: Lassen Sie uns nichts in der Schwebe lassen — Donnerstag 15 Uhr oder Freitag 10 Uhr für den Folgeschritt?",
      "Mini-Commitment-Frame: Statt 'überlegen' machen wir den kleinen Schritt zuerst — Datenimport / Setup-Call. Das Große entscheiden Sie, wenn Sie konkret sehen, was da ist.",
      "Konsequenz-Frame: Was passiert, wenn wir heute keinen nächsten Schritt fixieren? Erfahrungsgemäß wird das in 14 Tagen ein Stillstand. Können wir das jetzt verhindern?",
      "Echo-Frame: Wenn Sie ehrlich sind — was hält Sie wirklich zurück? Preis, Vertrauen, Timing, intern? Wenn ich das weiß, kann ich Ihnen einen sauberen Vorschlag machen.",
    ],
  },
];

export const importObjectionStarterPack = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({}).optional().parse(d))
  .handler(async ({ context }) => {
    const { supabase, userId } = context;

    // Aktive Org bestimmen
    const { data: membership } = await supabase
      .from("organization_members")
      .select("organization_id")
      .eq("user_id", userId)
      .eq("status", "active")
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();
    if (!membership) throw new Error("Keine aktive Organisation");
    const orgId = membership.organization_id as string;

    // Default-Playbook holen oder anlegen
    let { data: pb } = await supabase
      .from("playbooks")
      .select("id, status")
      .eq("organization_id", orgId)
      .eq("is_default", true)
      .maybeSingle();
    if (!pb) {
      const { data: created, error: pbErr } = await supabase
        .from("playbooks")
        .insert({
          organization_id: orgId,
          name: "Standard-Playbook (Variantenpaket)",
          description: "Kuratiertes Einwand-Variantenpaket mit Kaufmotiv-Frames.",
          status: "active",
          is_default: true,
          created_by: userId,
        })
        .select("id, status")
        .single();
      if (pbErr) throw pbErr;
      pb = created;
    } else if (pb.status !== "active") {
      await supabase.from("playbooks").update({ status: "active" }).eq("id", pb.id);
    }

    // Vorhandene Trigger sammeln → Duplikate je (type, trigger) skippen
    const { data: existing } = await supabase
      .from("playbook_entries")
      .select("objection_type, trigger_phrases")
      .eq("organization_id", orgId);
    const seen = new Set<string>();
    for (const e of existing ?? []) {
      const t: string[] = Array.isArray(e.trigger_phrases) ? e.trigger_phrases : [];
      for (const tp of t) seen.add(`${e.objection_type}::${String(tp).toLowerCase().trim()}`);
    }

    const toInsert = PACK
      .filter((p) => !p.trigger_phrases.every((tp) => seen.has(`${p.objection_type}::${tp.toLowerCase().trim()}`)))
      .map((p) => ({
        organization_id: orgId,
        playbook_id: pb!.id,
        objection_type: p.objection_type,
        trigger_phrases: p.trigger_phrases,
        responses: p.responses,
        status: "active" as const,
        created_by: userId,
      }));

    if (!toInsert.length) {
      return { inserted: 0, skipped: PACK.length, playbook_id: pb.id };
    }
    const { error } = await supabase.from("playbook_entries").insert(toInsert);
    if (error) throw error;
    return { inserted: toInsert.length, skipped: PACK.length - toInsert.length, playbook_id: pb.id };
  });
