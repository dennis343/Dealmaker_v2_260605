WITH v AS (
  INSERT INTO public.app_versions(version, released_at, summary)
  VALUES ('0.409', now(), 'Webhook-Handler aufgeräumt')
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id
)
INSERT INTO public.changelog_entries(version_id, category, title, description, position)
SELECT v.id, 'fix'::changelog_category,
  'Webhook-Handler aufgeräumt',
  'Touchpoint-/Ad-Spend-/Inbound-Lead-Endpoints: ungenutzte Imports entfernt, doppelte Match-Query bei Ad-Spend-Upsert entfernt, robustere null-/Wert-Behandlung für utm_campaign.',
  0
FROM v;
