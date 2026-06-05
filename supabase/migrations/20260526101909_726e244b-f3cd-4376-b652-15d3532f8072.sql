
INSERT INTO app_versions (version, released_at, summary)
VALUES ('0.658', now(), 'Leads-Ansicht: Header-Layout begradigt und Aktionen-Spalte wieder sichtbar.')
ON CONFLICT (version) DO NOTHING;

INSERT INTO changelog_entries (version_id, category, title, description)
SELECT id, 'fix', 'Leads: „Neuer Lead" überlappte Banner, „Aktionen"-Spalte unsichtbar',
'Header-Aktionen liegen jetzt sauber in einer Reihe rechts (bzw. komplett unter dem Titel auf schmalen Breiten) und überlappen den Info-Banner nicht mehr. „Aktionen"-Spalte ist nicht mehr sticky/clipped — Anrufen + Bearbeiten erscheinen wieder am rechten Tabellenrand.'
FROM app_versions WHERE version = '0.658';

UPDATE feedback_items
SET status = 'awaiting_user_check',
    admin_response = 'Behoben in v0.658: (1) Header-Buttons (Power Dialer / CSV-Export / Neuer Lead) liegen jetzt sauber in einer rechtsbündigen Reihe bzw. fallen komplett unter den Titel — keine Überlappung mit dem Info-Banner mehr. (2) Die „Aktionen"-Spalte (Anrufen, Bearbeiten) war als sticky-right gerendert, was bei border-separate-Tabellen in einigen Browser-Konstellationen die Zelle visuell verschluckt. Sticky-Position entfernt, die Spalte erscheint jetzt zuverlässig am rechten Rand. Bitte gegenchecken.',
    updated_at = now()
WHERE id = '7cec7375-7277-4076-99aa-7dc64b80406e';
