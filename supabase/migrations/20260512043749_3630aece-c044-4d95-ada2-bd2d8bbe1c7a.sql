-- v0.483: Produkt-Tour eingeführt
UPDATE public.changelog_entries SET
  description = 'Eine 6-stufige Tour stellt Power-Dialer, zentrale Telefonie, Audit-Log, Performance-Monitor und Hilfe vor. Status pro Nutzer in user_feature_tours – sie erscheint nur einmal und lässt sich abbrechen oder Schritt-für-Schritt durchklicken.',
  benefit = 'Auch bestehende Setter und Closer entdecken neue Funktionen ohne Schulungs-Termin – betrifft alle aktiven Org-Mitglieder beim nächsten Login.',
  link = '/profile?tab=handbuch',
  cta_label = 'Handbuch öffnen'
WHERE title = 'Neu: Mehrstufige Produkt-Tour beim Login';

-- v0.484: Mobile-Optimierung Tour
UPDATE public.changelog_entries SET
  description = 'Auf Mobilgeräten erscheint die Tour als Bottom-Sheet mit Drag-Handle, Safe-Area-Padding, vollflächigen Tap-Targets, gestapeltem Footer und Slide-from-bottom-Animation. Auf Desktop bleibt das zentrierte Modal erhalten.',
  benefit = 'Vertrieblicher unterwegs (Smartphone, Tablet) können die Tour ohne Frickelei durchklicken – betrifft alle, die mobil arbeiten.',
  link = '/profile?tab=handbuch',
  cta_label = 'Handbuch ansehen'
WHERE title = 'Mobile-Optimierung der Produkt-Tour';

-- v0.485: Handbuch erweitert
UPDATE public.changelog_entries SET
  description = 'Onboarding-Checkliste auf 7 Schritte (inkl. Video-Dienst und Produkt-Tour). Funktionsübersicht ergänzt um Phasen-Automationen, Geräte, Video-Dienste, Audit-Log, Blockierte Anrufe, Performance-Monitor, Feedback, Tarif & Sicherheit. FAQ ergänzt um Audit-Log, Performance, Geräte, Video, Produkt-Tour.',
  benefit = 'Jeder neue Bereich der App ist ohne Rückfrage selbsterklärend – betrifft alle Nutzer, vor allem Onboarding-Verantwortliche und Admins.',
  link = '/profile?tab=handbuch',
  cta_label = 'Handbuch öffnen'
WHERE title = 'Handbuch um neue Funktionen erweitert';

-- v0.486: Spotlight-Tour
UPDATE public.changelog_entries SET
  description = 'Die Tour markiert das jeweils relevante Sidebar-Element (Power-Dialer, Administration, Profil) mit einem dimmenden Spotlight-Overlay statt nur Modal. Wenn das Element nicht sichtbar ist (z. B. Sidebar eingeklappt), fällt sie automatisch auf das Modal zurück.',
  benefit = 'Nutzer sehen sofort, wo der erwähnte Button in der App liegt – betrifft alle, die die Tour das erste Mal sehen oder neu starten.',
  link = '/profile?tab=handbuch',
  cta_label = 'Tour erneut starten'
WHERE title = 'Spotlight-Highlight in der Produkt-Tour';

UPDATE public.changelog_entries SET
  description = 'Im Profil-Header gibt es einen Button „Tour erneut starten". Server-Function setzt user_feature_tours auf pending zurück und ein globales Event re-öffnet die Tour sofort.',
  benefit = 'Nach Updates oder beim Onboarding neuer Geräte/Browser kann jeder Nutzer die Tour eigenständig wiederholen – betrifft alle Endnutzer.',
  link = '/profile',
  cta_label = 'Zum Profil'
WHERE title = 'Tour erneut starten im Profil';

UPDATE public.changelog_entries SET
  description = '/admin/perf und /admin/call-blocks rendern auf <640px Karten statt Tabellen, mit kompakten KPI-Kacheln und sichtbarem Grund-Badge.',
  benefit = 'Admins können Performance-Werte und blockierte Anrufe auch unterwegs am Smartphone scannen – betrifft Admin- und Audit-Rollen.',
  link = '/admin/perf',
  cta_label = 'Monitor öffnen'
WHERE title = 'Mobile-Polish für Performance-Monitor & blockierte Anrufe';

UPDATE public.changelog_entries SET
  description = '21 Linter-Warnungen zu SECURITY DEFINER-Funktionen wurden geprüft (RLS-Helper wie has_permission/is_org_member, Org-RPCs für Geräte-Pairing, Tarif-Trial). Alle führen interne auth.uid()-Checks aus und sind in der Security-Memory dokumentiert.',
  benefit = 'Keine Lärm-Warnungen mehr beim nächsten Security-Audit – betrifft Admins/Auditoren, kein UI-Effekt.',
  link = '/admin/audit',
  cta_label = 'Audit-Log'
WHERE title = 'Security-Linter abgearbeitet';

-- v0.487: Handbuch & Changelog Vollständigkeitsschub
INSERT INTO public.app_versions (version, released_at, summary, headline, intro)
VALUES (
  '0.487', now(),
  'Changelog mit Nutzen & Links, Handbuch um Admin-Sub-Bereiche erweitert, FAQ mit Troubleshooting',
  'Handbuch und Changelog auf einen Schlag aktuell',
  'Jeder neue Funktionsbereich erscheint jetzt im Changelog mit konkretem Nutzen, Zielgruppe und einem direkten Link ins Handbuch oder ins Modul. Das Handbuch deckt alle Admin-Unterseiten ab. Die FAQ enthält für Audit-Log, Performance-Monitor, blockierte Anrufe, Video-Dienste und Produkt-Tour echte Troubleshooting-Antworten.'
) ON CONFLICT (version) DO NOTHING;

INSERT INTO public.changelog_entries (version_id, category, title, description, benefit, link, cta_label, position)
SELECT v.id, x.category::public.changelog_category, x.title, x.description, x.benefit, x.link, x.cta_label, x.position
FROM public.app_versions v,
LATERAL (VALUES
  ('improvement'::text,
   'Changelog mit Nutzen & Verlinkung',
   'Alle Einträge der letzten Releases (v0.483–v0.486) haben jetzt einen ausformulierten Nutzen („Was bringt mir das?"), eine Zielgruppen-Angabe und einen direkten Link/CTA zum betroffenen Modul oder Handbuch-Abschnitt.',
   'Du erkennst auf einen Blick, was eine Version für dich konkret bedeutet und springst direkt dorthin – betrifft alle Nutzer im Profil → Changelog.',
   '/profile?tab=changelog', 'Changelog ansehen', 1),
  ('improvement',
   'Handbuch um Admin-Bereiche erweitert',
   'Funktions-Kacheln im Handbuch ergänzt um Benutzer & Rollen, Teams, Lead-Scoring, Custom Fields, Calendly, Marketing-Integrationen, API & Webhooks, Aufnahme-Regeln, KI-Coaching, Modul-Status, Org-Video-Integrationen, Reporting, Suche und Tarif-Übersicht.',
   'Jeder Menüpunkt der App ist jetzt im Handbuch erklärt und verlinkt – betrifft alle Nutzer, besonders Admins und neue Mitglieder.',
   '/profile?tab=handbuch', 'Handbuch öffnen', 2),
  ('improvement',
   'FAQ mit Troubleshooting für neue Module',
   'FAQ-Antworten zu Audit-Log, Performance-Monitor, blockierten Anrufen, Video-Diensten und Produkt-Tour um typische Nutzerfehler ergänzt: Wo finde ich das?, Warum sehe ich nichts?, Was tun bei abgelaufenem OAuth-Token?, Tour kommt nicht / kommt immer wieder.',
   'Erste Selbsthilfe-Anlaufstelle bevor jemand ein Ticket öffnet – betrifft Endnutzer und Support.',
   '/profile?tab=handbuch', 'FAQ ansehen', 3)
) AS x(category, title, description, benefit, link, cta_label, position)
WHERE v.version = '0.487';