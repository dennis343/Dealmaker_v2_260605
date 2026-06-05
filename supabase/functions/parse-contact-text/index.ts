// parse-contact-text
// Nimmt rohen, kopierten Text (E-Mail-Signatur, Web-Snippet, vCard, Notiz)
// und liefert strukturierte Kontakt-/Lead-Felder zurück. Nutzt Lovable AI
// Gateway (gemini-2.5-flash) mit Tool-Calling für deterministische JSON-Form.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { buildCorsHeaders, preflight } from "../_shared/cors.ts";
import { callModuleAi } from "../_shared/aiProvider.ts";

// N-2: CORS-Allowlist per request (siehe _shared/cors.ts)

const SYSTEM = `Du bist ein präziser Daten-Extraktor für ein deutsches Inkasso-/Schuldenregulierungs-CRM.
Eingabe: beliebiger Freitext (z.B. E-Mail-Signatur, vCard, kopierter Webseiten-Ausschnitt, handgeschriebene Notiz).
Aufgabe: Extrahiere die Kontakt- und Fall-Felder so sauber wie möglich. Niemals raten.

REGELN:
- Vorname/Nachname: trenne Anrede ("Herr","Frau","Dr.","Prof.") und Titel ab; lasse sie im Original.
- E-Mail: lowercase, trim. Nur valide Adressen.
- Telefon: behalte führendes "+" und Ziffern; entferne Leerzeichen, Klammern, Bindestriche, Punkte. Bei reiner Inlandsnummer ohne Vorwahl: nicht raten.
- debt_amount: nur Zahl in Euro (z.B. "ca. 12.500 EUR" -> 12500). Komma als Dezimaltrenner.
- debt_country: ISO-2 (DE, AT, CH, ...) wenn ableitbar.
- urgency_level: nur wenn der Text klar Dringlichkeit nennt (low|medium|high|critical).
- free_text: kompakte Zusammenfassung des Anliegens / der Situation in 1–3 Sätzen, deutsch, neutral. Keine Mutmaßungen.
- occasion: kurzer Anlass (z.B. "Mahnbescheid erhalten", "Pfändung droht").
- Felder, die du NICHT sicher extrahieren kannst: leer lassen (nicht erfinden).`;

const TOOL = {
  type: "function",
  function: {
    name: "submit_contact",
    description: "Strukturierte Kontakt- und Fall-Daten",
    parameters: {
      type: "object",
      properties: {
        first_name: { type: "string" },
        last_name: { type: "string" },
        email: { type: "string" },
        phone: { type: "string" },
        company: { type: "string", description: "Firma/Organisation, falls erkennbar" },
        city: { type: "string" },
        country: { type: "string", description: "Wohnsitz-Land, ISO-2 wenn möglich" },
        title: { type: "string", description: "Lead-Titel, kurz (max 80)" },
        occasion: { type: "string" },
        debt_amount: { type: "number" },
        debt_country: { type: "string" },
        urgency_level: { type: "string", enum: ["low", "medium", "high", "critical"] },
        free_text: { type: "string" },
        confidence: { type: "number", description: "0..1, wie sicher die Extraktion insgesamt ist" },
      },
      required: [],
    },
  },
};

Deno.serve(async (req) => {
  const corsHeaders = buildCorsHeaders(req);
  const jres = (body: any, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  if (req.method === "OPTIONS") return preflight(corsHeaders);
  try {
    const authHeader = req.headers.get("Authorization") ?? "";
    if (!authHeader.startsWith("Bearer ")) return jres({ ok: false, error: "missing auth" }, 401);

    const userClient = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } },
    );
    const { data: userRes } = await userClient.auth.getUser();
    if (!userRes?.user) return jres({ ok: false, error: "unauthorized" }, 401);

    const body = await req.json().catch(() => ({}));
    const raw = String(body?.text ?? "").slice(0, 8000).trim();
    const imageDataUrl = typeof body?.image === "string" ? body.image : "";
    const hasImage = /^data:image\/(png|jpe?g|webp|gif|heic|heif);base64,/i.test(imageDataUrl)
      && imageDataUrl.length < 8 * 1024 * 1024;
    if (!hasImage && raw.length < 3) return jres({ ok: false, error: "Text oder Bild erforderlich" }, 200);

    // Resolve org for the user
    const svc = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { data: membership } = await svc
      .from("organization_members")
      .select("organization_id")
      .eq("user_id", userRes.user.id)
      .eq("status", "active")
      .limit(1)
      .maybeSingle();
    const organizationId = (membership as { organization_id?: string } | null)?.organization_id;
    if (!organizationId) return jres({ ok: false, error: "Keine aktive Organisation" }, 200);

    const userContent: unknown = hasImage
      ? [
          {
            type: "text",
            text: raw.length >= 3
              ? `Extrahiere die Kontakt-/Lead-Felder aus dem Bild (Visitenkarte, Screenshot, Foto einer Notiz). Zusätzlicher Kontext:\n"""\n${raw}\n"""`
              : `Extrahiere die Kontakt-/Lead-Felder per OCR aus dem Bild (Visitenkarte, Screenshot, Foto einer Notiz). Wenn etwas nicht sicher lesbar ist, Feld leer lassen.`,
          },
          { type: "image_url", image_url: { url: imageDataUrl } },
        ]
      : `Extrahiere aus folgendem Text:\n"""\n${raw}\n"""`;

    let aiResult;
    try {
      aiResult = await callModuleAi({
        module: "contact_parsing",
        organizationId,
        userId: userRes.user.id,
        messages: [
          { role: "system", content: SYSTEM },
          { role: "user", content: userContent },
        ],
        tools: [TOOL],
        toolChoice: { type: "function", function: { name: "submit_contact" } },
      });
    } catch (e) {
      console.error("parse-contact-text ai error", e);
      return jres({ ok: false, error: e instanceof Error ? e.message : "AI Fehler" }, 200);
    }
    const aiJson = aiResult.response as any;
    const call = aiJson.choices?.[0]?.message?.tool_calls?.[0];
    if (!call) return jres({ ok: false, error: "Keine Extraktion." }, 200);

    let args: any = {};
    try { args = JSON.parse(call.function.arguments || "{}"); } catch { /* noop */ }

    const out = sanitize(args);
    return jres({ ok: true, data: out });
  } catch (e) {
    console.error("parse-contact-text fatal", e);
    return jres({ ok: false, error: e instanceof Error ? e.message : "unknown" }, 500);
  }
});

function sanitize(a: any) {
  const str = (v: any, max = 200) =>
    typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";
  const phone = (v: any) => {
    const s = typeof v === "string" ? v : "";
    const cleaned = s.replace(/[^\d+]/g, "");
    if (!cleaned) return "";
    // collapse multiple "+" to single leading
    const plus = cleaned.startsWith("+");
    const digits = cleaned.replace(/\+/g, "");
    return (plus ? "+" : "") + digits;
  };
  const email = (v: any) => {
    const s = typeof v === "string" ? v.trim().toLowerCase() : "";
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) ? s : "";
  };
  const num = (v: any) => {
    if (typeof v === "number" && isFinite(v) && v >= 0) return Math.round(v * 100) / 100;
    if (typeof v === "string") {
      const n = Number(v.replace(/\./g, "").replace(",", "."));
      return isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
    }
    return null;
  };
  const ctry = (v: any) => {
    const s = str(v, 8).toUpperCase();
    return /^[A-Z]{2}$/.test(s) ? s : "";
  };
  const urg = (v: any) =>
    ["low", "medium", "high", "critical"].includes(v) ? v : "";

  return {
    first_name: str(a.first_name, 80),
    last_name: str(a.last_name, 80),
    email: email(a.email),
    phone: phone(a.phone),
    company: str(a.company, 160),
    city: str(a.city, 120),
    country: ctry(a.country) || str(a.country, 60),
    title: str(a.title, 100),
    occasion: str(a.occasion, 200),
    debt_amount: num(a.debt_amount),
    debt_country: ctry(a.debt_country),
    urgency_level: urg(a.urgency_level),
    free_text: str(a.free_text, 800),
    confidence: typeof a.confidence === "number" ? Math.max(0, Math.min(1, a.confidence)) : null,
  };
}

