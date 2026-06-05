-- 1) Schema-Erweiterung
ALTER TABLE public.playbook_entries
  DROP CONSTRAINT IF EXISTS playbook_entries_objection_type_check;
ALTER TABLE public.playbook_entries
  ADD CONSTRAINT playbook_entries_objection_type_check
  CHECK (objection_type = ANY (ARRAY[
    'preis','timing','bedarf','vertrauen','wettbewerb','intern','sonstiges',
    'abschluss','discovery'
  ]));

ALTER TABLE public.playbooks
  ADD COLUMN IF NOT EXISTS is_default boolean NOT NULL DEFAULT false;

CREATE UNIQUE INDEX IF NOT EXISTS uq_playbooks_default_per_org
  ON public.playbooks (organization_id) WHERE is_default;

-- 2) Seed-Funktion
CREATE OR REPLACE FUNCTION public.seed_default_playbook(_org_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _pb_id uuid;
BEGIN
  -- existiert bereits?
  SELECT id INTO _pb_id FROM public.playbooks
   WHERE organization_id = _org_id AND is_default = true LIMIT 1;
  IF _pb_id IS NOT NULL THEN
    RETURN _pb_id;
  END IF;

  INSERT INTO public.playbooks (organization_id, name, description, status, is_default)
  VALUES (
    _org_id,
    'Standard-Playbook (Dirk Kreuter & Baulig)',
    'Sofort einsatzfähiges Verkaufs-Playbook auf Basis der bewährten Methoden von Dirk Kreuter und der Baulig Brüder. Enthält Einwandbehandlung, Bedarfsanalyse-Fragen und Vertragsabschluss-Formulierungen, die in der Live-Auswertung automatisch zum gesagten Wort des Interessenten eingeblendet werden.',
    'active',
    true
  ) RETURNING id INTO _pb_id;

  -- ─── Einwandbehandlung ────────────────────────────────────────────
  INSERT INTO public.playbook_entries (organization_id, playbook_id, objection_type, trigger_phrases, responses) VALUES
  (_org_id, _pb_id, 'preis',
   ARRAY['zu teuer','zu hoch','viel geld','zu viel','das ist teuer','kostet zu viel','kann ich mir nicht leisten','das budget','preis ist hoch','das ist mir zu','rechnet sich nicht'],
   '["Verstehe — wenn wir den Preis kurz beiseitelegen: Wäre das Ergebnis sonst genau das, was Sie brauchen? (Kreuter-Wertfrage)","Im Vergleich zu was genau ist es Ihnen zu teuer? — damit ich mit Ihnen den richtigen Maßstab anlege.","Was würde es Sie kosten, wenn Sie das Problem in den nächsten 6 Monaten NICHT lösen? Lassen Sie uns das einmal gegenrechnen.","Angenommen, der Preis wäre für Sie passend — gäbe es dann noch einen anderen Grund, warum wir heute nicht starten?"]'::jsonb),

  (_org_id, _pb_id, 'timing',
   ARRAY['ich muss überlegen','muss drüber nachdenken','schlafen drüber','melde mich','geben sie mir zeit','muss das sacken','nicht der richtige zeitpunkt','vielleicht später','jetzt nicht'],
   '["Absolut, eine gute Entscheidung will überlegt sein. Damit Sie das nicht im Kopf haben — was genau ist der Punkt, den Sie noch klären möchten? (Kreuter)","Wenn Sie ehrlich auf einer Skala von 1 bis 10 sind: Wo stehen wir heute? Und was fehlt zur 10?","Verstehe. Wann genau wäre denn der bessere Zeitpunkt — und was wäre dann anders als heute?","Lassen Sie uns einen verbindlichen Folgetermin einplanen, damit das Thema nicht im Tagesgeschäft untergeht. Passt Ihnen Dienstag oder Donnerstag besser?"]'::jsonb),

  (_org_id, _pb_id, 'intern',
   ARRAY['muss mit meiner frau','mit meinem mann','mit meinem partner','mit dem chef','mit meinem team','muss ich abstimmen','rücksprache halten','muss erst klären','meine frau','mein mann'],
   '["Das ist nachvollziehbar. Damit Sie es nicht aus dem Kopf erklären müssen — wann sprechen Sie mit Ihrer Partnerin/Ihrem Partner? Lassen Sie uns direkt jetzt einen kurzen gemeinsamen Termin einplanen. (Baulig)","Was glauben Sie, wird die wichtigste Frage sein — damit Sie eine klare Antwort dabei haben?","Wenn es nur an Ihnen läge: Würden Sie heute starten?","Bringen Sie sie/ihn am besten direkt mit dazu — 15 Minuten reichen, dann sind beide auf demselben Stand."]'::jsonb),

  (_org_id, _pb_id, 'preis',
   ARRAY['kein budget','kein geld','kann mir das nicht leisten','geht finanziell nicht','keine mittel','bin pleite','nichts übrig'],
   '["Verstehe. Lassen Sie uns kurz schauen — was wäre für Sie überhaupt machbar pro Monat?","Was kostet Sie die aktuelle Situation jeden Monat — in Geld, Zeit, Nerven? Genau das ist die Vergleichsgrundlage.","Wir haben Ratenmodelle, die genau dafür gemacht sind. Welche Rate wäre für Sie planbar?","Wenn das Budget nicht das Hindernis wäre — würden Sie es machen wollen? Dann lassen Sie uns gemeinsam einen Weg finden."]'::jsonb),

  (_org_id, _pb_id, 'bedarf',
   ARRAY['kein interesse','brauche ich nicht','passt nicht','nicht relevant','interessiert mich nicht','schon erledigt'],
   '["Vollkommen in Ordnung. Damit ich Sie nicht weiter aufhalte — was genau passt aus Ihrer Sicht nicht? Dann weiß ich, ob ich Ihnen wirklich helfen kann. (Kreuter Bedarfs-Reframing)","Viele unserer besten Kunden haben am Anfang genau dasselbe gesagt. Darf ich Ihnen kurz sagen, was sie umgestimmt hat?","Was müsste sich ändern, damit es für Sie interessant würde?","Wenn ich Ihnen in 60 Sekunden zeige, warum es doch für Sie relevant ist — bekomme ich diese 60 Sekunden?"]'::jsonb),

  (_org_id, _pb_id, 'wettbewerb',
   ARRAY['habe schon einen anbieter','arbeite mit','sind woanders','anderer anbieter','konkurrenz','andere firma','schon kunde bei'],
   '["Top, dann wissen Sie, worauf es ankommt. Was ist der eine Punkt, an dem Sie sich heute eine Verbesserung wünschen würden?","Ich frage nicht, um Sie wegzukaufen — sondern weil ein Vergleich Ihnen Verhandlungsmacht gibt. Was wäre Ihnen wichtig zu wissen?","Wenn Ihr aktueller Anbieter perfekt wäre, würden Sie mir nicht zuhören. Wo hakt es?","Lassen Sie uns einen Side-by-Side-Vergleich machen — Sie entscheiden danach, ob es Ihnen einen Wechsel wert ist."]'::jsonb),

  (_org_id, _pb_id, 'sonstiges',
   ARRAY['schicken sie mir','unterlagen','infos per mail','prospekt','flyer','dokumentation','schicken sie was','mail mir'],
   '["Mache ich gerne — und damit ich Ihnen nicht 30 Seiten schicke, die Sie nie lesen: Was sind die 1–2 Punkte, die für Sie wirklich entscheidend sind? (Kreuter Vorwand-Test)","Erfahrungsgemäß landen Unterlagen ungelesen im Postfach. Lassen Sie uns die 10 Minuten lieber jetzt nutzen — danach wissen Sie, ob es passt.","Klar. Welcher Termin in den nächsten 3 Tagen passt Ihnen, damit wir die Unterlagen gemeinsam durchgehen?","Welche Frage müsste auf Seite 1 beantwortet sein, damit Sie sagen: ja, das schaue ich mir genauer an?"]'::jsonb),

  (_org_id, _pb_id, 'vertrauen',
   ARRAY['kenne sie nicht','vertraue ich nicht','seriös','referenzen','kann ich Ihnen vertrauen','habt ihr bewertungen','beweis','garantie'],
   '["Absolut berechtigte Frage. Wir haben über X Kunden in Ihrer Situation begleitet — soll ich Ihnen 2 Referenzen nennen, die Sie selbst anrufen können? (Baulig Social Proof)","Was wäre für Sie der Beweis, dass wir die Richtigen sind?","Wir geben Ihnen schriftlich Folgendes zu: [Garantie/Erfolgsversprechen]. Reicht Ihnen das als erster Schritt?","Lassen Sie uns klein anfangen — ein klar abgegrenzter erster Schritt, danach entscheiden Sie, ob wir weitermachen."]'::jsonb),

  -- ─── Vertragsabschluss-Formulierungen (Closings) ───────────────────
  (_org_id, _pb_id, 'abschluss',
   ARRAY['was kostet','wie läuft das ab','wie geht es weiter','was muss ich tun','wie melde ich mich','vertrag','unterschreiben','wie schnell','wann startet'],
   '["Sehr gerne — dann lassen Sie uns das jetzt direkt verbindlich machen. Möchten Sie mit Variante A oder Variante B starten? (Alternativ-Abschluss)","Damit ich es richtig zusammenfasse: Sie wollen X erreichen, bis Y, mit Budget Z — habe ich Sie richtig verstanden? Dann halten wir es genau so fest. (Zusammenfassungs-Abschluss)","Soll ich Ihnen die Unterlagen heute noch per E-Mail senden, sodass Sie morgen früh starten können?","Passt Ihnen der Start am Montag oder lieber Mittwoch?"]'::jsonb),

  (_org_id, _pb_id, 'abschluss',
   ARRAY['ja das klingt gut','das passt','das hört sich gut an','das gefällt mir','interessant','bin dabei','machen wir','ok','einverstanden'],
   '["Sehr gut — dann machen wir es genau so. Ich brauche von Ihnen nur noch [X], und wir starten. (Direkter Abschluss)","Perfekt. Dann halten wir Folgendes fest: [Zusammenfassung]. Ich schicke Ihnen die Bestätigung in den nächsten 5 Minuten — bitte einmal kurz bestätigen, dann sind wir live.","Ich freue mich. Lassen Sie uns gleich den nächsten Schritt vereinbaren: passt Ihnen [Termin A] oder [Termin B]?"]'::jsonb),

  (_org_id, _pb_id, 'abschluss',
   ARRAY['hypothetisch','angenommen','wenn ich','würden sie','könnten sie','probieren'],
   '["Angenommen, wir lösen genau das für Sie — würden Sie heute mit uns starten wollen? (Hypothetisches Closing — Kreuter)","Wenn ich Ihnen jetzt zeige, dass [Hauptbedenken] gelöst ist — gibt es dann noch einen Grund zu warten?","Stellen Sie sich vor, das Problem ist in 30 Tagen weg — was ist der erste Unterschied, den Sie merken? Genau dafür starten wir heute."]'::jsonb),

  -- ─── Discovery / Bedarfsanalyse ────────────────────────────────────
  (_org_id, _pb_id, 'discovery',
   ARRAY['mein problem','meine situation','aktuell habe ich','bei mir ist','ich habe','ich brauche','suche nach'],
   '["Damit ich Sie nicht mit Standardlösungen langweile: Was ist die EINE Sache, die sich für Sie ändern muss?","Wenn wir in 12 Monaten zurückblicken — woran erkennen Sie, dass wir den richtigen Job gemacht haben?","Was haben Sie bisher schon probiert — und woran ist es gescheitert?","Wer ist außer Ihnen noch von der Entscheidung betroffen?"]'::jsonb);

  RETURN _pb_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.seed_default_playbook(uuid) FROM anon, authenticated;

-- 3) Auto-Seed bei neuer Organisation
CREATE OR REPLACE FUNCTION public.trg_org_seed_default_playbook()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  PERFORM public.seed_default_playbook(NEW.id);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_orgs_seed_default_playbook ON public.organizations;
CREATE TRIGGER trg_orgs_seed_default_playbook
  AFTER INSERT ON public.organizations
  FOR EACH ROW EXECUTE FUNCTION public.trg_org_seed_default_playbook();

-- 4) Für alle bestehenden Organisationen ausführen
DO $$
DECLARE _org record;
BEGIN
  FOR _org IN SELECT id FROM public.organizations LOOP
    PERFORM public.seed_default_playbook(_org.id);
  END LOOP;
END $$;

-- 5) Helper RPC für die Edge-Function: usage_count atomar erhöhen
CREATE OR REPLACE FUNCTION public.increment_playbook_entry_usage(_entry_id uuid)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  UPDATE public.playbook_entries
     SET usage_count = usage_count + 1
   WHERE id = _entry_id;
$$;
REVOKE EXECUTE ON FUNCTION public.increment_playbook_entry_usage(uuid) FROM anon, authenticated;

-- 6) Changelog
WITH v AS (
  INSERT INTO public.app_versions (version, released_at, summary)
  VALUES ('0.456', now(), 'Sales-Playbook mit Dirk-Kreuter- & Baulig-Wissen serienmäßig integriert')
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description)
SELECT v.id, 'feature', 'Standard-Sales-Playbook automatisch dabei',
  'Jede Organisation startet ab sofort mit einem fertigen Verkaufs-Playbook auf Basis der bewährten Methoden von Dirk Kreuter und den Baulig Brüdern. Enthalten sind starke Einwandbehandlungen (Preis, Bedenkzeit, Entscheider, Budget, kein Interesse, Wettbewerb, Unterlagen-Vorwand, Vertrauen) sowie bewährte Vertragsabschluss-Formulierungen (Alternativ-Abschluss, Zusammenfassungs-Abschluss, hypothetisches Closing, Termin-Sicherung). Während eines Live-Gesprächs erkennt die Call Intelligence das Gesagte des Interessenten in nahezu Echtzeit und blendet die passende Antwort sofort ein — gleichzeitig wird gemessen, welche Antworten in der Praxis funktionieren.'
FROM v;