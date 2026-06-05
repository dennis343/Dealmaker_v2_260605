# Klon-Anleitung für neue Kundeninstanzen

Schritt-für-Schritt-Checkliste, um eine neue Dealmaker-CRM-Instanz für einen
weiteren Kunden bereitzustellen.

## 1. Lovable-Projekt klonen
- Projekt im Lovable-Workspace duplizieren ("Remix").
- Lovable Cloud aktivieren — eigener Supabase-Backend wird automatisch angelegt.
- Domain / Subdomain konfigurieren.

## 2. Umgebungs-Secrets setzen
Im Workspace **Build Secrets** und im Projekt **Secrets** folgende Werte hinterlegen:

| Secret                       | Pflicht | Zweck                                                                  |
|------------------------------|---------|------------------------------------------------------------------------|
| `API_KEY_ENCRYPTION_KEY`     | ja      | 32-Byte-Hex zum Verschlüsseln aller AI-Provider-Keys (`openssl rand -hex 32`). **Einmal generieren, sicher speichern** — Verlust = alle gespeicherten Keys werden unlesbar. |
| `LOVABLE_API_KEY`            | ja      | Wird automatisch durch Lovable AI Gateway bereitgestellt — Fallback für `google` und `openai`. |
| `OPENAI_API_KEY`             | optional| System-Fallback wenn weder Personal- noch Org-Key vorhanden.            |
| `ANTHROPIC_API_KEY`          | optional| dito für Anthropic.                                                    |
| `MISTRAL_API_KEY`            | optional| dito für Mistral.                                                      |
| `STRIPE_SECRET_KEY`          | wenn Add-ons aktiv | Stripe-Integration für Add-on-Käufe.                          |
| Telefonie-/SMTP-/Webhook-Secrets | wenn aktiv | Siehe einzelne Module unter `/admin/integrations`.                |

> **Wichtig:** Der `API_KEY_ENCRYPTION_KEY` darf **niemals** rotiert werden,
> ohne vorher alle gespeicherten `org_api_keys` und `user_api_keys` zu
> entschlüsseln und mit dem neuen Key neu zu verschlüsseln. Bei Verlust:
> alle Provider-Keys löschen und neu eintragen lassen.

## 3. Initiale Org & Super-Admin
- Über Sign-Up den ersten Nutzer anlegen.
- In Supabase Studio (oder via SQL): `organization_members.role_id` auf
  `Super Admin` setzen für diesen Nutzer.
- Anschließend stehen `/admin/*` Routen offen, inkl. `/admin/ai-settings`.

## 4. KI-Modi pro Modul setzen
Unter **`/admin/ai-settings → Modelle & Modi`** für jedes Modul wählen:

- **DSGVO** — nur EU-Modelle (Mistral). Niedrige Kosten, höchste Compliance.
- **Balanced** — Gemini Flash via Lovable Gateway. Standard-Empfehlung.
- **Performance** — Gemini Pro / GPT-5. Höchste Qualität, höhere Kosten.

Die Auswahl wird in `public.settings` (Key: `ai_mode_<modul>`) gespeichert
und vom geteilten Helper `supabase/functions/_shared/aiProvider.ts`
ausgelesen.

## 5. API-Keys hinterlegen (optional)
Hierarchie der Schlüsselauflösung pro Provider:

1. **Persönlich** — Nutzer trägt eigenen Key unter `/profile?tab=verbindungen` ein.
2. **Organisation** — Super Admin trägt Org-Key unter `/admin/ai-settings → API-Keys` ein.
3. **System** — `LOVABLE_API_KEY` (für `google`/`openai`) bzw. provider-spezifische ENV-Vars.

Ohne Org- oder Personal-Keys läuft die Instanz vollständig über Lovable AI
und wird nach Lovable-AI-Tarif abgerechnet.

## 6. Modell-Preise pflegen
Tabelle `public.ai_model_pricing` enthält Preise je 1 Mio Tokens. Bei
Preisänderungen der Anbieter manuell aktualisieren — sonst zeigt das
Kosten-Dashboard veraltete Werte. Pricing-Inserts sind Super-Admin-only.

## 7. Cleanup-Cron (empfohlen)
`ai_usage_log` wächst kontinuierlich. Empfohlen: pg_cron-Job, der Einträge
älter als 90 Tage löscht (separate Migration je Instanz, falls gewünscht).

## 8. Sanity-Check
- [ ] Login funktioniert
- [ ] `/admin/ai-settings` öffnet sich (3 Tabs sichtbar)
- [ ] Modus speichern → Toast erscheint, beim Reload bleibt Wert
- [ ] Ein Test-Call (Live-Coach o.ä.) erzeugt einen Eintrag in `ai_usage_log`
- [ ] Kosten-Dashboard zeigt diesen Eintrag

Bei Problemen: Logs unter **Lovable Cloud → Backend → Logs** und
`server-function-logs` für serverseitige Fehler prüfen.
