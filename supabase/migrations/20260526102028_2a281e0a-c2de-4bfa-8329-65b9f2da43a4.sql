UPDATE feedback_items
SET status = 'awaiting_user_check',
    admin_response = 'Analyse: Das ist kein Bug, sondern die Standard-Funktionsweise von Placetels Click-to-Dial (/v2/calls). Es handelt sich um einen Two-Leg-Callback:

1. Placetel ruft zuerst die SIP-Nebenstelle des Agenten an (damit ist sichergestellt, dass der Agent wirklich verfuegbar ist).
2. Erst nach Annahme wird die Zielnummer (Kunde) aufgebaut und zusammengefuehrt.

Das spart Kunden-Klingelzeit, wenn der Agent nicht am Platz ist, und ist bei allen REST-basierten CTI-APIs (Placetel, sipgate, 3CX, etc.) so geloest. Die Placetel-API bietet keine Option, das umzudrehen.

Moegliche Alternativen:
- CTI-Desktop-Client von Placetel verwenden (callto:-Protokoll, im System bereits als clicktodial_url_template hinterlegt). Dort wird der ausgehende Anruf direkt vom Softphone aus initiiert, ohne Callback an die Nebenstelle.
- Auto-Answer an der SIP-Nebenstelle aktivieren (Snom/Yealink/Softphone). Dann klingelt das Agent-Leg nur ganz kurz und wird automatisch durchgestellt - fuehlt sich an wie ein normaler Outbound-Call.
- Fuer volle Kontrolle: direkt per WebRTC/SIP.js im Browser einwaehlen statt REST-Callback - das waere aber ein groesseres Telephony-Refactor.

Empfehlung: Auto-Answer am Tisch-/Softphone einschalten. Bitte kurz bestaetigen, dann schliesse ich das Ticket.',
    updated_at = now()
WHERE id = '59596f28-9aa1-41f0-9471-d94a73a6520a';