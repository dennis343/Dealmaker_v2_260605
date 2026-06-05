WITH v AS (
  INSERT INTO public.app_versions (version, summary, headline, intro)
  VALUES (
    '0.668',
    'Leads-Liste nutzt die volle Breite, Score-Begründung im Lead nach unten verschoben, Captcha im Passwort-vergessen-Flow startet automatisch.',
    'Aufgeräumte Lead-Ansicht & Captcha-Fix',
    'Drei aus dem Bugreporter gemeldete Probleme behoben.'
  )
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description, benefit, position)
SELECT v.id, c.category::changelog_category, c.title, c.description, c.benefit, c.position FROM v,
(VALUES
  ('improvement','Leads-Tabelle nutzt volle Breite','Der Container fuer die Lead-Liste war auf max-w-7xl begrenzt, wodurch die Aktionsspalte abgeschnitten wurde.','Alle Spalten - inklusive Anrufen - sind ohne horizontales Scrollen sichtbar.',1),
  ('improvement','Lead-Detail: Kontakt zuerst, Score-Begruendung spaeter','Die ausfuehrliche Score-Begruendung wandert ans Ende der Detailseite, sodass Kontakt, Notiz und Aktivitaet zuerst sichtbar sind.','Wichtige Infos sofort sichtbar, weniger Scrollen fuer die haeufigsten Handgriffe.',2),
  ('fix','Passwort vergessen: Captcha startet automatisch','Das ALTCHA-Widget laeuft jetzt direkt beim Seitenaufruf, mit klarem Status-Hinweis und deaktiviertem Submit-Button bis zur Verifizierung.','Keine Fehlermeldungen mehr beim ersten Klick auf Reset-Link senden.',3)
) AS c(category, title, description, benefit, position);

UPDATE public.feedback_items
SET status = 'resolved'
WHERE id IN (
  '0408e405-d0c4-43ca-8b0b-ae9d0ea500f2',
  '2bef5546-9868-40b2-916e-86be07040996'
)
AND status <> 'resolved';