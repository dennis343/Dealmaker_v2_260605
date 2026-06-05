ALTER TYPE public.addon_tier RENAME VALUE 'starter' TO 'basis';
ALTER TYPE public.addon_tier RENAME VALUE 'pro' TO 'erweitert';
ALTER TYPE public.addon_tier RENAME VALUE 'scale' TO 'voll';

ALTER TABLE public.organization_addons
  ADD COLUMN IF NOT EXISTS flat_price_eur numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS per_user_overage_eur numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS included_seats integer NOT NULL DEFAULT 5;

UPDATE public.organization_addons SET
  flat_price_eur = CASE tier WHEN 'basis' THEN 150 WHEN 'erweitert' THEN 300 WHEN 'voll' THEN 500 END,
  per_user_overage_eur = CASE tier WHEN 'basis' THEN 30 WHEN 'erweitert' THEN 60 WHEN 'voll' THEN 100 END,
  included_seats = 5,
  monthly_surcharge_pct = 0
WHERE flat_price_eur = 0;

WITH v AS (
  INSERT INTO public.app_versions (version, released_at, summary)
  VALUES ('0.511', now(), 'Pricing-Rework: Core-Version klargestellt; Add-on-Stufen heißen Basis/Erweitert/Voll mit pauschalem Preis (€150/€300/€500 je 5 User pro Monat) statt prozentualem Aufpreis. Zusätzliche User werden anteilig (€30/€60/€100) berechnet. Bestehende Buchungen wurden 1:1 migriert.')
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description, position)
SELECT v.id, c.category::changelog_category, c.title, c.description, c.position FROM v, (VALUES
  ('improvement', 'Add-on-Stufen umbenannt', 'Marketing Analytics und Call Intelligence heißen jetzt Basis · Erweitert · Voll. Bestehende Buchungen wurden ohne Funktionsverlust übernommen.', 1),
  ('improvement', 'Pauschal-Preise statt prozentualer Aufschlag', 'Add-ons kosten jetzt €150/€300/€500 pro Monat – pauschal für bis zu 5 User. Ab User 6 werden €30/€60/€100 pro zusätzlichem User berechnet.', 2),
  ('feature', 'Stripe-Produkte angelegt', 'Core-Tarife Starter/Pro/Scale (monatlich + jährlich, inkl. Setup-Gebühr) sowie alle sechs Add-on-Pakete sind im Payment-System hinterlegt und buchbar.', 3)
) AS c(category, title, description, position);