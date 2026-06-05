WITH v AS (
  INSERT INTO public.app_versions (version, released_at, summary)
  VALUES ('0.603', now(), 'Sicherheits-Hardening: Multi-Tenant-Schutz für persönliche KI-Keys + abgeschottete Verschlüsselungs-Funktionen.')
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description, position)
SELECT v.id, c.category::public.changelog_category, c.title, c.description, c.pos
FROM v, (VALUES
  ('security','Multi-Tenant-Schutz für persönliche KI-Keys','Persönliche API-Keys werden nun strikt pro (User × Organisation × Anbieter) gespeichert. Verhindert versehentliches Überschreiben zwischen Mandanten.',1),
  ('security','Verschlüsselungs-Funktionen abgeschottet','encrypt_api_key/decrypt_api_key sind nicht mehr über die öffentliche API aufrufbar — nur noch serverseitig (Defense-in-Depth, DSGVO-konform).',2)
) AS c(category,title,description,pos);