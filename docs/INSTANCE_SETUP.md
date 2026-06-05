# Neue CRM-Instanz für einen neuen Kunden ausrollen

Dieses Dokument beschreibt den vollständigen Workflow, mit dem dieses CRM
für einen neuen Kunden als saubere, eigenständige Instanz ausgerollt wird —
**ohne** Code-Anpassungen und **ohne** Datenfragmente aus bestehenden Instanzen.

---

## Architektur-Garantien

| Bereich            | Verhalten beim Ausrollen einer neuen Instanz                       |
| ------------------ | ------------------------------------------------------------------ |
| Demo-Daten         | Bleiben in der Ursprungs-Supabase-Instanz. Werden **nicht** kopiert. |
| Migrationen mit UUID-Bezug | Nur No-Ops (`WHERE EXISTS`) — keine Fremdreferenzen.        |
| Trigger-Seeds      | Greifen automatisch bei jeder neuen Organisation (Playbook, KI-Settings, Recording-Policy, Demo-Rolle). |
| Bootstrap-User     | Generisch über Einladung — kein hartkodierter Sonderfall mehr.     |
| Service-Role-Key   | Server-only, nie im Frontend, kein Cross-Instance-Leak.            |

---

## Ablauf

### 1. Projekt remixen

In Lovable: Projekt → ⋯ → **Remix**. Es entsteht ein neues Repo + ein **frisches**
Supabase-Projekt. Keine Daten der Ursprungsinstanz wandern mit.

### 2. Migrationen laufen automatisch

Beim ersten Start des neuen Lovable-Projekts werden alle Migrationen aus
`supabase/migrations/` ausgeführt. Dadurch entsteht:

- Schema (Tabellen, Enums, Indizes, RLS-Policies)
- Funktionen und Trigger (inkl. `provision_new_instance`, `seed_standard_roles`)
- Die ursprüngliche Seed-Organisation „Kanzlei Verbracken & Partner" (historischer Initial-Seed)

> **Hinweis:** Die historische Seed-Org bleibt aus Kompatibilitätsgründen im
> Initial-Migrationsfile. Sie kann nach dem Provisioning einer Kunden-Org
> entweder umbenannt (Onboarding-Wizard) oder gelöscht werden.

### 3. Neue Kunden-Org anlegen

Im Supabase SQL-Editor des **neuen** Projekts:

```sql
SELECT public.provision_new_instance(
  p_name           => 'Musterkanzlei GmbH',
  p_slug           => 'musterkanzlei',
  p_admin_email    => 'admin@musterkanzlei.de',
  p_primary_color  => '#0F2A47',
  p_secondary_color=> '#B91C1C'
);
```

Damit werden in einem Aufruf:

- Organisation angelegt
- 9 Standardrollen geseedet (Super Admin, Admin, Sales Manager, Client Relations, Setter, Closer, Backoffice, Viewer, Compliance Viewer)
- Demo-Rolle automatisch via Trigger ergänzt
- Default-Playbook geseedet (Trigger)
- KI-Standard-Settings geseedet (Trigger)
- Recording-Policy geseedet (Trigger)
- Admin-E-Mail als `invited` in `organization_members` vor-allokiert

### 4. Admin-Signup

Der Admin registriert sich mit der hinterlegten E-Mail über die normale Login-
Seite (Google oder E-Mail/Passwort). `handle_new_user` ordnet ihn automatisch
über die Einladung der korrekten Org als Super Admin zu.

### 5. Onboarding-Wizard (UI)

Beim ersten Login öffnet sich automatisch der Onboarding-Wizard unter
`/admin/organization`:

- Branche, Hauptthema, Produkte, Zielgruppe
- Tonalität (Do/Don't, Beispiele)
- Marke & Absender (Farbe, Logo, From-Adresse, Domain)
- KI-Schalter pro Funktion (Smart-Paste, Skript-Vorschläge, Coaching, Call-Notizen)

### 6. Team einladen

Unter `/admin/users` weitere Teammitglieder mit Rolle einladen. Eingeladene
User werden bei der ersten Anmeldung automatisch über `handle_new_user`
verknüpft.

### 7. (Optional) Initial-Seed-Org aufräumen

Wenn die historische „Kanzlei Verbracken & Partner"-Org nicht benötigt wird:

```sql
-- Nur sicher ausführen, wenn keine echten Daten daran hängen!
DELETE FROM public.organizations WHERE slug = 'verbracken';
```

---

## Troubleshooting

| Problem | Ursache / Lösung |
| --- | --- |
| Admin landet nach Signup nicht in seiner Org | E-Mail-Schreibweise prüfen — `provision_new_instance` normalisiert auf lowercase; Vergleich erfolgt case-insensitiv. |
| 11 Rollen statt 9 angezeigt | Demo-User + ggf. Customer-Role werden via Trigger ergänzt — das ist erwartet. |
| Onboarding-Wizard öffnet nicht | Erst Super-Admin-Login nötig (`/admin/organization` ist nur für Super Admins). |
| Slug bereits vergeben | `provision_new_instance` wirft `invalid_slug` bzw. Unique-Verstoß auf `organizations.slug` — anderen Slug wählen. |
| Service-Role-Key fehlt im neuen Projekt | Lovable Cloud setzt ihn automatisch — falls nicht: Projektsettings → Cloud → reconnect. |

---

## Datenisolations-Check (vor Go-Live)

Im neuen Projekt einmal ausführen — alle Ergebnisse sollten der neuen Org gehören:

```sql
SELECT 'orgs' tbl, count(*) FROM public.organizations
UNION ALL SELECT 'members', count(*) FROM public.organization_members
UNION ALL SELECT 'deals',   count(*) FROM public.deals
UNION ALL SELECT 'contacts',count(*) FROM public.contacts;
```

Erwartet nach Provisioning + erstem Admin-Signup: 1–2 Orgs (neu + ggf. Initial-Seed),
genau ein Member (der Admin), 0 Deals/Contacts.
