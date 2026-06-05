WITH new_v AS (
  INSERT INTO public.app_versions (version, released_at, summary)
  VALUES ('0.316', now(), 'Lead-Detailseite klickbar & Custom-Felder')
  ON CONFLICT (version) DO UPDATE SET released_at = EXCLUDED.released_at
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description)
SELECT id, c::changelog_category, t, d FROM new_v, (VALUES
  ('fix','Lead-Karten klickbar','Behoben: Klick auf eine Lead-Zeile öffnete keine Detailseite, weil leads.tsx als Layout-Route ohne Outlet behandelt wurde. Datei zu leads.index.tsx umbenannt.'),
  ('feature','Lead-Vollansicht','Klick auf einen Lead öffnet die vollständige Detailansicht inkl. Kontakt, Falldaten, Score-Begründung, Notizen, Aktivitäts-Timeline und Anrufhistorie.'),
  ('feature','Benutzerdefinierte Felder','Neues Tabellenpaar custom_field_definitions / custom_field_values mit RLS. Admins können im Admin-Bereich „Felder (Leads)" beliebige Zusatzfelder anlegen (Text, Zahl, Währung, Datum, Auswahl, Multi-Select, Boolean, E-Mail/Phone/URL).'),
  ('feature','25 CRM-Standardfelder','Bei Migration werden für jede Organisation Standardfelder (Branche, Firma, Größe, Jahresumsatz, Lead-Quelle Detail, Empfehlung, Kontaktweg, Anrufzeitpunkt, Sprache, Familienstand, Kinder, Beschäftigung, Einkommen, Wohnsituation, Adresse, Geburtstag, Follow-up, DSGVO/Marketing-Consent, LinkedIn, Website, Tags) automatisch angelegt.'),
  ('feature','Inline-Editor in Lead-Detail','Neue „Weitere Felder"-Karte auf der Lead-Detailseite mit passenden Eingabewidgets je Feldtyp.')
) AS x(c,t,d);