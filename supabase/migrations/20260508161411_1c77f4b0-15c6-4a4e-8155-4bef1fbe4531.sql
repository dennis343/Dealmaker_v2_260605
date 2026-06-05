
REVOKE ALL ON FUNCTION public.create_device_pairing_token(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.redeem_device_pairing_token(text, text, text, text, text) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.create_device_pairing_token(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.redeem_device_pairing_token(text, text, text, text, text) TO authenticated;

WITH v AS (
  INSERT INTO public.app_versions (version, summary, released_at)
  VALUES ('0.357', 'Gerätekopplung: EXECUTE-Rechte für eingeloggte Nutzer ergänzt', now())
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description, position)
SELECT v.id, 'fix'::changelog_category,
  'Gerätekopplung: EXECUTE-Rechte ergänzt',
  'Den RPCs create_device_pairing_token / redeem_device_pairing_token fehlte das EXECUTE-Recht für die Rolle "authenticated" – dadurch schlug jede QR-Kopplung mit "permission denied" fehl. Rechte sauber gesetzt: anon revoked, authenticated granted.',
  0 FROM v;
