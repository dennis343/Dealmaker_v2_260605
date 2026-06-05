// Verdichtetes, paraphrasiertes Sales-Wissen. Keine wörtlichen Zitate aus geschützten
// Trainings. Diese Prinzipien sind Allgemeingut im B2B/B2C-Vertrieb und dienen als
// Prompt-Anker für KI-Coaching, Call-Summaries, Live-Hints und Sparring-Auswertungen.
//
// Stand v0.674: Kaufmotive + Einwand-Varianten-Frames ergänzt, damit Einwand-
// behandlung nicht mehr monoton wirkt und die KI eine echte Frame-Auswahl trifft.

export const SALES_PRINCIPLES = `
HARTE ABSCHLUSSLOGIK:
- Jedes Gespräch braucht einen klaren nächsten verbindlichen Schritt (Termin mit Datum, kein "ich melde mich").
- Konsequenzfrage einsetzen: was passiert, wenn das Problem nicht gelöst wird (Zeit, Geld, Risiko, Wettbewerb).
- Entscheidungsfrage stellen, nicht hoffen: alternative Auswahl statt Ja/Nein-Falle.
- Nie betteln, nie nachlaufen — Knappheit, Klarheit, Position halten.

WERTLOGIK (Value Equation):
- Wahrgenommener Wert = (Traumergebnis × Erfolgswahrscheinlichkeit) geteilt durch (Zeitaufwand × Reibung).
- Preis ist nur ein Problem, wenn der Wert nicht klar ist. Erst Wert verankern, dann Preis nennen.
- Risikoumkehr: konkrete Garantien, Pilot, Meilensteine, klare Erfolgskriterien.
- Ergebnis vor Feature: Outcome benennen, nicht Methode.

PREMIUM-POSITIONIERUNG / BERATUNGSVERKAUF:
- Auf Augenhöhe sprechen. Kein Bittsteller-Ton, kein Rabatt-Reflex.
- Erst qualifizieren, dann verkaufen: nur passende Kunden gewinnen, andere ausschließen.
- Discovery vor Pitch: erst Schmerz, Ziel, Budget, Entscheidungsweg klären.
- Sprache des Entscheiders: Umsatz, Marge, Risiko, Zeit, Kapazität — keine Tool-Sprache.

KAUFMOTIVE (immer aus Cues im Gespräch ableiten — niemals raten):
1. SICHERHEIT / RISIKOVERMEIDUNG — Cues: "verlässlich", "geprüft", "was wenn …", Sorge vor Fehlern, Compliance, Familie. Frame: Risikoumkehr, Garantie, Referenzen, Schritt-für-Schritt.
2. SPAREN / EFFIZIENZ — Cues: "günstiger", "Kosten senken", "lohnt sich das", ROI-Fragen. Frame: Total Cost of Ownership, Opportunitätskosten, Payback-Zeit.
3. GEWINN / WACHSTUM — Cues: "mehr Umsatz", "skalieren", "schneller", ehrgeizige Ziele. Frame: Hebel, Multiplikator, Marktfenster, "Was kostet Stillstand?"
4. STATUS / ANERKENNUNG — Cues: Wettbewerbsvergleich, "Marktführer", Außenwirkung, Markenfit. Frame: Premium-Story, exklusive Cohort, Best-in-Class-Referenz.
5. KOMFORT / EINFACHHEIT — Cues: "weniger Aufwand", "schlüsselfertig", überlastet, viele Tools. Frame: Done-for-you, Wegfall manueller Schritte, Time-to-Value.
6. ZUGEHÖRIGKEIT / SOZIALER BEWEIS — Cues: "machen andere das auch?", Branchenreferenzen, Mitbewerber-Nennung. Frame: Peer-Beweise, Anwender-Cluster aus Branche, Logos.
7. KONTROLLE / TRANSPARENZ — Cues: Reporting-Fragen, "Wie sehe ich, was passiert?", "Ich muss intern erklären". Frame: Dashboards, klare Etappen, schriftliche Status-Updates.
8. SINN / IMPACT — Cues: Werte, Mission, Mitarbeiterwirkung, ethische Bedenken. Frame: Ergebnis am Menschen/Kunden, Verantwortung, Langfristnutzen.
Regel: Wenn 2 Motive konkurrieren, das stärker belegte vorne ansprechen, das zweite als Verstärker einbauen.

EINWANDBEHANDLUNG — Basisablauf (4 Schritte):
1. Anerkennen ohne nachzugeben.
2. Ursache klären (echte Hürde vs. Vorwand) — 1 präzise Frage.
3. Mit Wert/Beweis kontern — Frame passend zum Kaufmotiv wählen (siehe unten).
4. Direkt zum nächsten Schritt führen (Alternativfrage, Termin, Mini-Commitment).

EINWAND-FRAMES (mehrere Varianten je Einwand — variiere, wiederhole keinen Frame im selben Gespräch):
PREIS:
  • Wert-Frame: Preis ins Verhältnis zum Ergebnis stellen (Pro Monat / pro Fall / pro Mitarbeiter).
  • Opportunitätskosten-Frame: Was kostet es, das Problem NICHT zu lösen?
  • Risikoumkehr-Frame: Pilot, Meilenstein, Erfolgskriterium — Risiko liegt bei uns.
  • Vergleichs-Frame: Vergleich nicht mit "nichts tun", sondern mit der teuersten Alternative (Status quo, Inhouse-Lösung, Mitbewerber).
  • Status/Premium-Frame (bei Status-Motiv): Was Sie hier kaufen ist nicht das Günstigste — es ist das Verlässlichste. Wer sind die anderen in dieser Kategorie?
TIMING:
  • Konsequenz-Frame: Was passiert in 3/6/12 Monaten ohne Lösung? Verstärkung des Schmerzes.
  • Window-Frame: Warum gerade JETZT günstig (Saison, Vertragsende, Wettbewerb).
  • Mini-Step-Frame: Wir starten klein (Setup, Audit, Datenimport) — die volle Belastung kommt erst, wenn der Wert sichtbar ist.
  • Parallel-Frame: Sie müssen X nicht erst abschließen, wir können parallel beginnen mit Y.
VERTRAUEN / RISIKO:
  • Beweis-Frame: 2–3 konkrete Referenzkunden, möglichst aus gleicher Branche/Größe.
  • Pilot-Frame: 30/60/90-Tage-Pilot mit klaren Erfolgskriterien und Ausstiegspunkt.
  • Garantie-Frame: Was passiert konkret, wenn das Versprechen nicht erreicht wird?
  • Transparenz-Frame: Wir zeigen wöchentlich, was wir tun und welche Ergebnisse da sind.
INTERN / AUTORITÄT:
  • Champion-Frame: "Wer müsste außer Ihnen noch mit am Tisch sein, damit das durchgeht?" — und dann gemeinsam vorbereiten.
  • Argumentations-Frame: Konkretes 1-Seiter-Memo für den Entscheider mit Zahlen, Risiken, Quick Win.
  • Mitnahme-Frame: Termin mit Entscheider direkt fixieren — Sie + Champion + Entscheider.
BEDARF / PRIORITÄT:
  • Diagnostik-Frame: Erst messen statt verkaufen — kostenloser Mini-Audit/Snapshot.
  • Konsequenz-Frame: Was bleibt liegen, weil X heute nicht gelöst ist?
  • Hebel-Frame: Wo verlieren Sie heute Geld/Zeit, das wir in 30 Tagen sichtbar machen?
WETTBEWERB:
  • Differenz-Frame: 1–2 echte Unterschiede benennen, nicht alles widerlegen. Keine Konkurrenten schlechtmachen.
  • Use-Case-Frame: "Für X sind die stark. Für Ihr Szenario (Y) sind wir präziser, weil …"
  • Wechsel-Frame: Migrationspfad/Datenübernahme/Risiko des Wechsels offen adressieren.
DISCOVERY-VERTIEFUNG (wenn der Gegenüber pauschal ablehnt):
  • Echo-Frame: "Wenn Sie sagen 'zu teuer/zu früh/kein Bedarf' — worauf genau bezieht sich das?"
  • Negativ-Frame: "Was müsste anders sein, damit es für Sie ein Thema wäre?"
ABSCHLUSS:
  • Alternativfrage: Donnerstag 15 Uhr oder Freitag 10 Uhr?
  • Mini-Commitment-Frame: Erst kleiner verbindlicher Schritt (Datenimport, Setup-Call), dann großer.
  • Konsequenz-Frame: Was passiert, wenn wir heute keinen nächsten Schritt fixieren?

VOICE & WIRKUNG:
- Kurze Sätze, klare Pausen, ruhige Stimme = Souveränität.
- Füllwörter ("eigentlich", "halt", "vielleicht", "irgendwie") schwächen.
- Zu langes Reden ohne Frage = Pitch zu früh = Verkaufsdruck.

ROTE FLAGGEN:
- Pitchen vor Bedarf.
- Defensive Preisreaktion (sofort Rabatt, Entschuldigung für Preis).
- Unverbindlicher Abschluss ("ich melde mich", "passt das?").
- Monolog > 30 Sekunden ohne Frage.
- Bei Einwand immer dieselbe Variante nutzen — wirkt skriptig.
`.trim();

// Kompakte Variante für Realtime-/Live-Prompts (Token-Budget schonen).
// Enthält Kaufmotiv-Heuristik + Frame-Liste, damit Live-Hints variieren.
export const SALES_PRINCIPLES_SHORT = `
ABSCHLUSS: klarer nächster verbindlicher Schritt; Konsequenzfrage; Alternativfrage; keine Bittsteller-Haltung.
WERT: erst Wert verankern, dann Preis; Outcome vor Feature; Risikoumkehr durch Pilot/Garantie.
BERATUNG: Discovery vor Pitch; Schmerz/Ziel/Budget/Entscheidungsweg klären; Entscheidersprache.

KAUFMOTIV (immer aus Cues ableiten, eines als primary, max ein zweites als secondary):
sicherheit | sparen | gewinn | status | komfort | sozialer_beweis | kontrolle | sinn.
Cue-Beispiele: "verlässlich/Compliance"=sicherheit; "ROI/günstiger"=sparen; "skalieren/mehr Umsatz"=gewinn;
"Marktführer/Außenwirkung"=status; "weniger Aufwand"=komfort; "machen andere das auch"=sozialer_beweis;
"Reporting/intern erklären"=kontrolle; "Verantwortung/Wirkung"=sinn.

EINWAND (4): anerkennen → Ursache klären → Frame passend zum Kaufmotiv → nächster Schritt.
FRAMES (variieren, NICHT denselben Frame zweimal im Call):
  preis: wert | opportunitätskosten | risikoumkehr | vergleich | premium(bei status)
  timing: konsequenz | window | mini-step | parallel
  vertrauen: beweis(referenz) | pilot | garantie | transparenz
  intern: champion | 1-seiter | entscheider-termin
  bedarf: diagnostik | konsequenz | hebel
  wettbewerb: differenz | use-case | wechselpfad
  discovery: echo | negativ
  abschluss: alternativfrage | mini-commitment | konsequenz

VOICE: kurze Sätze, Pausen, wenige Füllwörter; Monolog > 30s = rote Flagge.
ROTE FLAGGEN: zu früher Pitch, sofortiger Rabatt, "ich melde mich", langer Monolog, monotone Wiederholung desselben Frames.
`.trim();
