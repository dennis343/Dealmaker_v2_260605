-- 1) objection_library
CREATE TABLE public.objection_library (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid REFERENCES public.organizations(id) ON DELETE CASCADE,
  text text NOT NULL CHECK (length(text) BETWEEN 5 AND 500),
  category text NOT NULL CHECK (length(category) BETWEEN 2 AND 60),
  difficulty smallint NOT NULL DEFAULT 3 CHECK (difficulty BETWEEN 1 AND 5),
  ideal_response_structure text NOT NULL CHECK (length(ideal_response_structure) BETWEEN 10 AND 2000),
  example_response text CHECK (example_response IS NULL OR length(example_response) <= 2000),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_objection_library_org ON public.objection_library(organization_id) WHERE organization_id IS NOT NULL;
CREATE INDEX idx_objection_library_active ON public.objection_library(is_active) WHERE is_active = true;

ALTER TABLE public.objection_library ENABLE ROW LEVEL SECURITY;

-- Read: globale Vorlagen (organization_id IS NULL) für alle Authenticated; Org-Einträge nur für Mitglieder
CREATE POLICY obj_lib_select ON public.objection_library FOR SELECT TO authenticated
  USING (
    organization_id IS NULL
    OR public.is_org_member(organization_id)
  );

-- Insert / Update / Delete: nur Admins / Super Admins der Organisation (oder globale Einträge: niemand außer Backend)
CREATE POLICY obj_lib_admin_write ON public.objection_library FOR INSERT TO authenticated
  WITH CHECK (
    organization_id IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM public.organization_members m
      JOIN public.roles r ON r.id = m.role_id
      WHERE m.user_id = auth.uid()
        AND m.organization_id = objection_library.organization_id
        AND m.status = 'active'
        AND r.name = ANY (ARRAY['Super Admin','Admin'])
    )
  );

CREATE POLICY obj_lib_admin_update ON public.objection_library FOR UPDATE TO authenticated
  USING (
    organization_id IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM public.organization_members m
      JOIN public.roles r ON r.id = m.role_id
      WHERE m.user_id = auth.uid()
        AND m.organization_id = objection_library.organization_id
        AND m.status = 'active'
        AND r.name = ANY (ARRAY['Super Admin','Admin'])
    )
  );

CREATE POLICY obj_lib_admin_delete ON public.objection_library FOR DELETE TO authenticated
  USING (
    organization_id IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM public.organization_members m
      JOIN public.roles r ON r.id = m.role_id
      WHERE m.user_id = auth.uid()
        AND m.organization_id = objection_library.organization_id
        AND m.status = 'active'
        AND r.name = ANY (ARRAY['Super Admin','Admin'])
    )
  );

CREATE TRIGGER trg_objection_library_updated
  BEFORE UPDATE ON public.objection_library
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 2) drill_attempts
CREATE TABLE public.drill_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  objection_id uuid NOT NULL REFERENCES public.objection_library(id) ON DELETE CASCADE,
  transcript text NOT NULL CHECK (length(transcript) BETWEEN 1 AND 4000),
  score smallint NOT NULL CHECK (score BETWEEN 0 AND 100),
  strengths text[] NOT NULL DEFAULT '{}',
  improvements text[] NOT NULL DEFAULT '{}',
  next_step_tip text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_drill_attempts_user ON public.drill_attempts(user_id, created_at DESC);
CREATE INDEX idx_drill_attempts_org ON public.drill_attempts(organization_id, created_at DESC);

ALTER TABLE public.drill_attempts ENABLE ROW LEVEL SECURITY;

-- Read: eigene Versuche oder Admins der Org
CREATE POLICY drill_select_own_or_admin ON public.drill_attempts FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.organization_members m
      JOIN public.roles r ON r.id = m.role_id
      WHERE m.user_id = auth.uid()
        AND m.organization_id = drill_attempts.organization_id
        AND m.status = 'active'
        AND r.name = ANY (ARRAY['Super Admin','Admin'])
    )
  );

-- Insert: nur eigene Versuche und nur in einer Org, in der der User Mitglied ist
CREATE POLICY drill_insert_own ON public.drill_attempts FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND public.is_org_member(organization_id)
  );

-- 3) Seed globaler Vorlagen (organization_id NULL)
INSERT INTO public.objection_library (organization_id, text, category, difficulty, ideal_response_structure, example_response) VALUES
(NULL, 'Das ist mir zu teuer.', 'Preis', 3, 'Anerkennen → Ursache klären (Vergleich? Budget? Wert unklar?) → Wert/ROI verankern → konkreten nächsten Schritt vorschlagen.', 'Verstehe — darf ich kurz fragen, womit Sie das vergleichen? Wenn wir nachweisen, dass sich die Investition in unter X Monaten amortisiert, wäre das ein Thema?'),
(NULL, 'Schicken Sie mir mal Unterlagen.', 'Vertagung', 3, 'Anerkennen → Bedarf zurückspielen → Konsequenzfrage → verbindlichen Folgetermin statt PDF.', 'Klar, mache ich. Damit die Unterlagen passen: was wäre für Sie der eine wichtigste Punkt, den sie beantworten müssen? Lassen Sie uns dazu Donnerstag 11 Uhr 20 Minuten sprechen.'),
(NULL, 'Wir haben gerade keine Zeit dafür.', 'Timing', 3, 'Empathie → echte Ursache klären → Kosten des Nicht-Handelns → Mikro-Zusage.', 'Verstehe, das hört man oft. Liegt es eher an Kapazität oder an Priorität? Was kostet es Sie pro Monat, wenn sich daran nichts ändert?'),
(NULL, 'Wir arbeiten schon mit einem Anbieter.', 'Wettbewerb', 4, 'Anerkennen → was funktioniert / was nicht → Differenzierung anhand Schmerzpunkt → kleiner Vergleichs-Schritt.', 'Sinnvoll — was funktioniert dort heute schon gut, und wo wären Sie froh, wenn es besser liefe? Genau dort setzen wir an.'),
(NULL, 'Schicken Sie ein Angebot, ich schaue es mir an.', 'Vertagung', 3, 'Qualifizieren statt Angebot → Bedarf, Budgetrahmen, Entscheidungsweg klären → Termin mit Entscheider.', 'Bevor ich Ihnen etwas Falsches schicke: wer ist außer Ihnen an der Entscheidung beteiligt, und wann muss eine Lösung stehen?'),
(NULL, 'Ich muss das intern besprechen.', 'Entscheidung', 3, 'Mit-wem-Frage → gemeinsamen Termin mit Entscheider vorschlagen → Material für interne Diskussion liefern.', 'Verständlich — mit wem genau? Soll ich für 15 Minuten dazukommen, damit Rückfragen direkt geklärt sind?'),
(NULL, 'Können Sie nicht beim Preis noch was machen?', 'Preis', 4, 'Nicht reflexartig nachgeben → Wert restaten → Bedingung gegen Rabatt (Volumen, Laufzeit) → Entscheidung jetzt.', 'Beim Preis bin ich eng, aber ich kann etwas bewegen, wenn wir Y oder Z erweitern. Wäre das ein Weg?'),
(NULL, 'Ich melde mich.', 'Vertagung', 4, 'Nicht akzeptieren → konkreten nächsten Termin anbieten → Fallback-Termin reservieren.', 'Damit es nicht hängen bleibt: Donnerstag 10 oder Freitag 14 — was passt besser?'),
(NULL, 'Wir haben dafür gerade kein Budget.', 'Budget', 3, 'Budget vs. Priorität trennen → ROI-Story → kleinste sinnvolle Variante / Pilot.', 'Verstehe. Wenn sich das Thema in 90 Tagen rechnet, wäre dann ein kleiner Pilot über Budget XY denkbar?'),
(NULL, 'Wir haben gerade andere Prioritäten.', 'Timing', 3, 'Welche Prioritäten? → Verbindung zwischen denen und unserem Wert → späterer fixer Re-Engagement-Termin.', 'Was sind diese Prioritäten konkret? Ich frage, weil das hier oft genau zu Thema X beiträgt.'),
(NULL, 'Das machen wir intern.', 'Make-or-Buy', 4, 'Wertschätzen → echte Kosten (Personal, Zeit, Risiko) sichtbar machen → Vergleichsrechnung anbieten.', 'Wie viel Aufwand bindet das intern pro Monat — und was passiert, wenn die Kollegin ausfällt?'),
(NULL, 'Ich kenne Sie und Ihre Firma nicht.', 'Vertrauen', 2, 'Kurz Referenzen / Use Case nennen → Beweis statt Behauptung → kleiner risikoarmer nächster Schritt.', 'Fair. Wir arbeiten u. a. mit A, B, C. Möchten Sie 10 Minuten Case mit Zahlen sehen, dann entscheiden Sie?'),
(NULL, 'Wir hatten schlechte Erfahrungen mit so etwas.', 'Vertrauen', 4, 'Empathie → genau klären, was schiefging → wie unser Vorgehen das verhindert → Risikoumkehr.', 'Was war damals der Kernfehler? Ich sage Ihnen, wie wir genau das ausschließen, und wir machen einen kleinen Pilot.'),
(NULL, 'Ich brauche das nicht.', 'Bedarf', 4, 'Nicht überreden → Bedarf neu prüfen → Frage nach Zielen, Wachstum, Schmerzpunkten.', 'Verstanden. Damit ich Ihre Zeit nicht weiter strapaziere: wo läuft es bei Ihnen aktuell rund — und wo nicht?'),
(NULL, 'Das passt nicht zu unserem Geschäft.', 'Bedarf', 3, 'Konkretisieren lassen → Verständnis zeigen → branchen-spezifischen Use Case nennen.', 'Was passt aus Ihrer Sicht nicht? Wir arbeiten mit ähnlichen Firmen aus Ihrer Branche — vielleicht passt es doch.'),
(NULL, 'Schicken Sie eine E-Mail, ich schaue rein.', 'Vertagung', 3, 'Eine Frage stellen, die Antwort schafft → konkretes Follow-up mit Termin verbinden.', 'Mache ich. Eine Frage vorab, damit die Mail relevant ist: ...?'),
(NULL, 'Wir entscheiden im nächsten Quartal.', 'Timing', 3, 'Bis dahin Beziehung halten → konkrete Vorbereitungs-Schritte → Q-Anfangstermin fix.', 'Sinnvoll. Was muss bis dahin geklärt sein, damit Sie ohne Reibung entscheiden können? Tragen wir den 5. Januar gleich ein.'),
(NULL, 'Was ist der Haken?', 'Skepsis', 3, 'Offene Antwort → Grenzen ehrlich nennen → Vorteile dagegen stellen.', 'Ehrlich: Wenn X bei Ihnen unter Y liegt, lohnt es sich nicht. Sonst klar.'),
(NULL, 'Wir haben das schon versucht, das funktioniert nicht.', 'Skepsis', 4, 'Empathie → konkret nach Hindernissen fragen → was diesmal anders ist → kleiner Beweis.', 'Wie genau lief der Versuch? Wenn ich Ihnen zeige, was wir anders machen — wäre ein Test über 30 Tage denkbar?'),
(NULL, 'Können Sie mir eine Garantie geben?', 'Risiko', 3, 'Realistische Garantie oder Pilot mit klaren Erfolgskriterien → Risiko aufteilen.', 'Eine Garantie auf Wunder kann niemand geben. Aber wir machen einen Pilot mit klaren KPIs: erreichen wir X nicht, zahlen Sie Y nicht.'),
(NULL, 'Das ist mir zu kompliziert.', 'Reibung', 2, 'Empathie → Onboarding-Pfad in 3 Schritten → Kontaktperson nennen.', 'Verstehe. Es sind genau drei Schritte, jeder unter 30 Minuten — wir machen den ersten morgen 9 Uhr gemeinsam.'),
(NULL, 'Mein Chef muss zustimmen.', 'Entscheidung', 3, 'Wer ist der Chef? → Termin mit Chef vorschlagen → Material für Chef vorbereiten.', 'Klar. Soll ich für 10 Minuten dazu kommen, damit Ihr Chef direkt fragen kann? Wann passt es?'),
(NULL, 'Wir haben momentan einen Einstellungsstopp.', 'Budget', 3, 'Tool ≠ Personal-Kost → Effizienzhebel betonen → Pilot.', 'Genau deshalb spannend: damit muss niemand zusätzlich eingestellt werden. Wollen wir die Rechnung in 10 Minuten gemeinsam aufmachen?'),
(NULL, 'Ihre Konkurrenz ist günstiger.', 'Wettbewerb', 4, 'Vergleich auf gleicher Basis prüfen → Wertdifferenz aufzeigen → Bedingung gegen Anpassung.', 'Welcher Anbieter konkret und mit welchem Leistungsumfang? Auf gleicher Basis sieht das Bild meistens anders aus.'),
(NULL, 'Ich brauche mehr Bedenkzeit.', 'Vertagung', 3, 'Konkretisieren → was genau muss bedacht werden → Termin in 48–72 h.', 'Was genau möchten Sie noch durchdenken? Lassen Sie uns übermorgen 15 Minuten sprechen, dann entscheiden Sie sauber.'),
(NULL, 'Rufen Sie nächste Woche nochmal an.', 'Vertagung', 2, 'Direkt fixen Termin vereinbaren → nicht ins offene Loch verschieben.', 'Mache ich — Dienstag 10 oder Mittwoch 14, was passt?'),
(NULL, 'Können Sie das per Mail erklären?', 'Reibung', 2, 'Asynchron möglich, aber Ergebnis-Termin direkt anhängen.', 'Ja, ich schicke Ihnen eine kurze Übersicht — und reserviere 15 Minuten Donnerstag, falls Rückfragen kommen.'),
(NULL, 'Wir machen das nicht jetzt.', 'Timing', 4, 'Wann dann? → Konsequenzfrage → harter Follow-up-Termin.', 'Wann konkret dann? Und was kostet Sie die Verzögerung bis dahin?'),
(NULL, 'Ich glaube nicht, dass das in unserer Branche funktioniert.', 'Skepsis', 4, 'Konkreten Branchen-Case nennen → KPI-Vergleich → kleinen Test anbieten.', 'Wir haben Kunde X in genau Ihrer Branche, Ergebnis Y in Z Monaten. Möchten Sie den Case sehen?'),
(NULL, 'Das müssen wir uns intern erstmal anschauen.', 'Entscheidung', 3, 'Wer schaut, in welchem Zeitraum → Termin als Reminder → Material liefern.', 'Verständlich. Wer in welcher Rolle schaut sich das an, und wann sind Sie damit durch?');