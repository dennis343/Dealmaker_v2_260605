UPDATE feedback_items
SET status = 'awaiting_user_check',
    admin_response = 'Analyse: Hoechstwahrscheinlich Duplikat von Ticket abb49e65 ("Anruf ueber Anrufen bei Deal defekt"). Das App-seitige Verhalten ist identisch: Code triggert nur den Placetel Click-to-Dial (POST /v2/calls) - der Abbruch nach ~2s passiert auf SIP-/Provider-Ebene, nicht im Frontend (kein client-seitiger Timeout, kein AbortController, keine Hangup-Logik die nach 2s feuert).

Typische Ursachen fuer "Abbruch nach 1-10s" bei Placetel-CTI:
1. **SIP-Session-Timer (RFC 4028)**: Firewall/Router mit aktiver SIP-ALG verwirft Re-INVITES -> Session laeuft aus, Anruf wird gekappt. Fix: SIP-ALG am Router deaktivieren, STUN/ICE im Softphone aktivieren.
2. **Agent-Leg wird nicht richtig angenommen**: Wenn das Tisch-/Softphone das erste Bein (Agent-Callback) nicht vollstaendig durchstellt, killt Placetel die ganze Session. Fix: Auto-Answer pruefen.
3. **Call-Whisper/Pre-Bridge-Ansage** im Placetel-Routing zu lang -> Timeout. Im Placetel-Adminbereich deaktivieren.
4. **Codec-Mismatch** (G.722 vs G.711) -> Re-Negotiation schlaegt fehl. Nur G.711 a-law erzwingen.

Bitte einmal:
- SIP-ALG am Router/Firewall pruefen (meistens unter "NAT" oder "VoIP-Einstellungen")
- Im Placetel-Adminbereich pruefen, ob Anrufaufzeichnungs-Beep / Call-Whisper aktiv ist
- Falls Tischtelefon: Codec auf G.711 a-law fixieren

Wenn das Problem nach diesen Checks weiterhin auftritt, kann ich das Request-Log fuer ein Placetel-Support-Ticket exportieren. Bitte nach den Checks kurz bestaetigen.',
    updated_at = now()
WHERE id = 'b72780e9-912b-4ea5-9222-cd20e815b29e';