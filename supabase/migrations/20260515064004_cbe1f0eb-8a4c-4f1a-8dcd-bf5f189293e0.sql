WITH v AS (
  INSERT INTO public.app_versions (version, released_at, summary)
  VALUES ('0.604', now(), 'Sicherheits-Hardening: Branding-Storage org-isoliert, interne KI-Edge-Functions abgesichert, Twilio-Webhooks signaturgeprüft.')
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description, position)
SELECT v.id, c.cat::public.changelog_category, c.title, c.descr, c.pos
FROM v, (VALUES
  ('security','Branding-Storage strikt org-isoliert','Schreib-/Update-/Lösch-Berechtigungen für Logos werden jetzt aus dem Pfad abgeleitet. Admins einer Organisation können keine Logos anderer Organisationen mehr manipulieren. Auflisten aller Branding-Dateien ist nicht mehr möglich.',1),
  ('security','Interne KI-Edge-Functions abgesichert','transcribe-recording, summarize-call, coach-call, finalize-call-session und pull-telephony-recording prüfen jetzt das Service-Role-Token. Anonyme Aufrufe mit erratenen UUIDs werden abgewiesen — keine ungewollten KI-Kosten oder Datenpreisgaben mehr.',2),
  ('security','Twilio-Webhooks signaturgeprüft','twilio-twiml, twilio-status und twilio-media-stream verifizieren X-Twilio-Signature per HMAC-SHA1. Spoofing von Anruf-Callbacks, Fake-Consent-Logs und unbefugtes Streaming sind ausgeschlossen.',3)
) AS c(cat,title,descr,pos);