INSERT INTO public.app_versions(version, summary)
VALUES ('0.334', 'Geräte-Kopplung nach Login repariert: QR-/Login-Flow führt jetzt zuverlässig zur Verknüpfung im Backend.')
ON CONFLICT (version) DO NOTHING;

INSERT INTO public.changelog_entries(version_id, category, title, description, position)
SELECT id, 'fix', 'Geräte-Kopplung nach Login repariert', 'Der Login behält nun das Pairing-Ziel inklusive Token bei, sodass neu angemeldete Mobilgeräte nach dem Scan zuverlässig als gekoppelte Geräte gespeichert werden.', 1
FROM public.app_versions
WHERE version = '0.334'
  AND NOT EXISTS (
    SELECT 1
    FROM public.changelog_entries ce
    WHERE ce.version_id = public.app_versions.id
      AND ce.title = 'Geräte-Kopplung nach Login repariert'
  );