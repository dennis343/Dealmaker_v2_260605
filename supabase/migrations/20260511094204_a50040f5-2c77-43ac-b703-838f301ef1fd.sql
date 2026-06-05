insert into public.app_versions (version, released_at, summary) values ('0.436', now(), 'Safari-kompatibles Kopieren von Webhook-Token und URL.') on conflict (version) do nothing;
insert into public.changelog_entries (version_id, title, description, category, position)
select id, 'Browser-kompatibles Kopieren von Tokens', 'Webhook-Token und Webhook-URL lassen sich nun zuverlässig auch in Safari und älteren Browsern kopieren (Fallback über execCommand, Tap-to-Select im Token-Feld).', 'fix', 0
from public.app_versions where version='0.436';