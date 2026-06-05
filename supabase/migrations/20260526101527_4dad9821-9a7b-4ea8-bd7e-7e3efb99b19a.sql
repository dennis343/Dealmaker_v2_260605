
UPDATE feedback_items
SET status = 'awaiting_user_check',
    admin_response = 'Analyse: Der Click-to-Dial selbst (POST /v2/calls bei Placetel) ist erfolgreich — sonst würde gar nichts klingeln. Das beschriebene Symptom (durchgängiger Piepton über das Gespräch gemischt + automatisches Auflegen nach 5–10s) ist ein SIP/RTP-/Provider-Audio-Problem, KEIN Frontend- oder API-Bug auf unserer Seite. Wir steuern bei Placetel nur Click-to-Dial an; den Audio-Pfad/Codec/Session-Timer kontrolliert Placetel + die Hardware/Softphone-Konfiguration des SIP-Users.

Wahrscheinliche Ursachen (bitte in dieser Reihenfolge prüfen):
1) Bei Placetel an der betreffenden Nebenstelle/Sammelanschluss: „Gesprächsaufzeichnung mit Hinweiston / Mithörton (Monitor-Beep)" ist aktiv → durchgängiger Beep auf dem Bridge-Leg. Deaktivieren oder Hinweiston-Modus auf „nur Ansage zu Beginn" umstellen.
2) Auflegen nach 5–10s ist klassisches Symptom für ablaufenden SIP-Session-Timer (RFC 4028) ohne RTP-Re-INVITE-Antwort, meist verursacht durch NAT/Firewall der Softphone-/IP-TK-Seite. Im Softphone/TK STUN+ICE bzw. „SIP ALG" in der Firewall prüfen (SIP ALG meist deaktivieren).
3) Codec-Mismatch / Transcoding (G.722 ↔ G.711) kann ebenfalls Pfeifen/Beep-Artefakte erzeugen. Im SIP-Account am besten nur G.711 a-law erlauben und gegen-testen.
4) Falls vorhanden: „Call Whisper" / „Pre-Bridge-Announcement" in der Placetel-Routing-Regel deaktivieren — der Whisper-Tone wird sonst dauerhaft eingespielt.

Ohne Zugriff auf die Placetel-Account-Settings können wir das von der App-Seite nicht beheben. Sobald du oben gegengeprüft hast, bitte hier Status hinterlassen — falls Placetel das gegenteilig bestätigt (z. B. „API erzeugt Beep"), reichen wir das mit unserem Request-Log nach.',
    updated_at = now()
WHERE id = 'abb49e65-e80e-43fa-8620-fc75222e0728';
