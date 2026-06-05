
DO $$
DECLARE v_id uuid;
BEGIN
  -- 0.319 Bug Reporter
  INSERT INTO public.app_versions(version, summary, released_at)
  VALUES ('0.319', 'Bug Reporter mit Screenshot-Markierung & Admin-Übersicht', '2026-05-08 09:05:00+00')
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id INTO v_id;
  DELETE FROM public.changelog_entries WHERE version_id = v_id;
  INSERT INTO public.changelog_entries(version_id, category, title, description, position) VALUES
    (v_id, 'feature', 'Feedback-Widget integriert', 'Floating-Button öffnet Bug-/Feedback-Dialog mit Kontext (Route, Browser, Auflösung).', 1),
    (v_id, 'feature', 'Screenshot mit Bereichs-Markierung', 'Nutzer können einen Bildschirmausschnitt aufnehmen und nur den relevanten Bereich markieren.', 2),
    (v_id, 'feature', 'Admin-Übersicht /admin/feedback', 'Eingehende Bug-Reports werden zentral aufgelistet, Status-Pflege inklusive.', 3),
    (v_id, 'feature', 'Offene-Bugs-Badge in der Navigation', 'Aufsummierung offener Bugs neben dem Admin-Menüpunkt für schnellen Zugriff.', 4),
    (v_id, 'improvement', 'Mobile-optimiert', 'Widget und Cropper sind für Touch-Geräte und kleine Viewports optimiert.', 5);

  -- 0.320 Favicon & Apple Touch Icons
  INSERT INTO public.app_versions(version, summary, released_at)
  VALUES ('0.320', 'Favicon-Set & Apple-Touch-Icons (Safari, iOS, Android)', '2026-05-08 09:25:00+00')
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id INTO v_id;
  DELETE FROM public.changelog_entries WHERE version_id = v_id;
  INSERT INTO public.changelog_entries(version_id, category, title, description, position) VALUES
    (v_id, 'feature', 'Neues Markenzeichen-Favicon', 'Motivierendes Icon passend zur Vertriebs-App in 16/32/96/192/512 + .ico.', 1),
    (v_id, 'feature', 'Apple-Touch-Icons komplett', '120/152/167/180 px für iPhone, iPad und iPad Pro inkl. Home-Bildschirm-Anker.', 2),
    (v_id, 'fix', 'Cache-Buster für Browser', 'Safari/Chrome laden frische Icons (?v=2) statt alter, gecachter Versionen.', 3);

  -- 0.321 Sales Cockpit Redesign
  INSERT INTO public.app_versions(version, summary, released_at)
  VALUES ('0.321', 'Sales Cockpit – motivierendes Vertriebs-Dashboard', '2026-05-08 09:40:00+00')
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id INTO v_id;
  DELETE FROM public.changelog_entries WHERE version_id = v_id;
  INSERT INTO public.changelog_entries(version_id, category, title, description, position) VALUES
    (v_id, 'feature', 'Hero mit Tagesgruß & Sales-Zitaten', 'Personalisierte Begrüßung, Datum und rotierende Vertriebs-Quotes (z. B. Dirk Kreuter).', 1),
    (v_id, 'feature', 'Daily Mission Tracking', 'KPI-Karten mit Fortschrittsbalken: Calls, Gespräche, Termine vs. Tageszielen.', 2),
    (v_id, 'feature', 'Hit-List & heutige Aufgaben', 'Top-5 Hot-Leads nach Lead-Score plus offene/überfällige Tasks an einem Ort.', 3),
    (v_id, 'feature', 'Pipeline-Wert in Echtzeit', 'Aggregierte Forderungssumme aller offenen Cases als zentrale Steuerungsgröße.', 4),
    (v_id, 'fix', 'Korrekte Anrufzählung', 'Aktivitätsdaten werden aus call_activities (was_reached) statt generischer Tabelle geladen.', 5);

  -- 0.322 E-Mail-Versand
  INSERT INTO public.app_versions(version, summary, released_at)
  VALUES ('0.322', 'E-Mail-Versand: Einladungen & Cron-Auth repariert', '2026-05-08 09:50:00+00')
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id INTO v_id;
  DELETE FROM public.changelog_entries WHERE version_id = v_id;
  INSERT INTO public.changelog_entries(version_id, category, title, description, position) VALUES
    (v_id, 'fix', 'Einladungs-Mails werden zugestellt', 'Neue Nutzer erhalten automatisch Zugangsdaten – vorher wurde nur ein DB-Eintrag erzeugt.', 1),
    (v_id, 'fix', 'Cron-Job für Mail-Queue', 'dispatch-notification-emails nutzt jetzt korrekten Service-Role-Key (vorher 401).', 2),
    (v_id, 'feature', 'Aktion „Zugangsdaten senden"', 'Admins können bestehende Nutzer manuell erneut mit temporärem Passwort einladen.', 3),
    (v_id, 'security', 'Sender-Domain verifiziert', 'notify.beleg.eskalator.ag bestätigt – DKIM/SPF aktiv.', 4);

  -- 0.323 Realtime fix + Bug Reporter Position
  INSERT INTO public.app_versions(version, summary, released_at)
  VALUES ('0.323', 'Realtime-Fix für Bug-Counter & Widget-Position rechts', '2026-05-08 10:00:00+00')
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id INTO v_id;
  DELETE FROM public.changelog_entries WHERE version_id = v_id;
  INSERT INTO public.changelog_entries(version_id, category, title, description, position) VALUES
    (v_id, 'fix', 'Realtime-Channel-Konflikt behoben', 'cannot add postgres_changes after subscribe()-Fehler durch eindeutige Channel-Namen behoben.', 1),
    (v_id, 'improvement', 'Bug-Reporter-Button auf rechte Seite', 'Floating-Button kollidiert nicht mehr mit der linken Navigation.', 2);

  -- 0.324 Sidebar Verwaltung Cleanup + Changelog-Disziplin
  INSERT INTO public.app_versions(version, summary, released_at)
  VALUES ('0.324', 'Verwaltungs-Menü entschlackt & Changelog-Pflege automatisiert', '2026-05-08 10:10:00+00')
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id INTO v_id;
  DELETE FROM public.changelog_entries WHERE version_id = v_id;
  INSERT INTO public.changelog_entries(version_id, category, title, description, position) VALUES
    (v_id, 'improvement', 'Verwaltung zeigt nur noch Administration', 'Doppelte Untereinträge entfernt – alle Funktionen erreichbar über die Admin-Übersicht.', 1),
    (v_id, 'improvement', 'Changelog-Disziplin verankert', 'Interne Regel: jede Änderung bumpt APP_VERSION und legt Changelog-Eintrag an.', 2),
    (v_id, 'feature', 'Nachgepflegte Versionen 0.319–0.323', 'Bisher fehlende Releases (Bug Reporter, Favicon, Sales Cockpit, Mail-Fix, Realtime-Fix) ergänzt.', 3);
END $$;
