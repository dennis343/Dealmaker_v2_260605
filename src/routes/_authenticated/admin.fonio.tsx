import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { Bot, Copy, PhoneCall, Sparkles, CheckCircle2, AlertTriangle } from "lucide-react";
import {
  getFonioConfig,
  saveFonioConfig,
  testFonioConnection,
  listFonioCalls,
} from "@/lib/fonio.functions";
import { formatDistanceToNow } from "date-fns";
import { de } from "date-fns/locale";

export const Route = createFileRoute("/_authenticated/admin/fonio")({ component: FonioAdmin });

function FonioAdmin() {
  const qc = useQueryClient();
  const fetchCfg = useServerFn(getFonioConfig);
  const fetchCalls = useServerFn(listFonioCalls);
  const saveFn = useServerFn(saveFonioConfig);
  const testFn = useServerFn(testFonioConnection);

  const cfgQ = useQuery({ queryKey: ["fonio-cfg"], queryFn: () => fetchCfg() });
  const callsQ = useQuery({ queryKey: ["fonio-calls"], queryFn: () => fetchCalls() });

  const [form, setForm] = useState({
    is_active: false,
    fonio_agent_id: "",
    phone_number: "",
    language: "de-DE",
    voice: "",
    use_outbound: true,
    use_inbound: true,
    use_voicemail: true,
    auto_trigger_on_new_lead: false,
    greeting_script: "",
    qualification_questions: [] as string[],
    voicemail_audio_url: "",
    voicemail_message: "",
  });
  const [questionsText, setQuestionsText] = useState("");

  useEffect(() => {
    const c = cfgQ.data?.config;
    if (!c) return;
    setForm({
      is_active: c.is_active ?? false,
      fonio_agent_id: c.fonio_agent_id ?? "",
      phone_number: c.phone_number ?? "",
      language: c.language ?? "de-DE",
      voice: c.voice ?? "",
      use_outbound: c.use_outbound ?? true,
      use_inbound: c.use_inbound ?? true,
      use_voicemail: c.use_voicemail ?? true,
      auto_trigger_on_new_lead: c.auto_trigger_on_new_lead ?? false,
      greeting_script: c.greeting_script ?? "",
      qualification_questions: Array.isArray(c.qualification_questions) ? (c.qualification_questions as string[]) : [],
      voicemail_audio_url: c.voicemail_audio_url ?? "",
      voicemail_message: c.voicemail_message ?? "",
    });
    setQuestionsText(Array.isArray(c.qualification_questions) ? (c.qualification_questions as string[]).join("\n") : "");
  }, [cfgQ.data?.config?.id]);

  const saveMut = useMutation({
    mutationFn: async () =>
      saveFn({
        data: {
          ...form,
          voicemail_audio_url: form.voicemail_audio_url.trim() || null,
          voicemail_message: form.voicemail_message.trim() || null,
          qualification_questions: questionsText
            .split("\n").map((q) => q.trim()).filter(Boolean).slice(0, 20),
        },
      }),
    onSuccess: () => {
      toast.success("Fonio-Konfiguration gespeichert");
      qc.invalidateQueries({ queryKey: ["fonio-cfg"] });
    },
    onError: (e: any) => toast.error(e.message),
  });

  const testMut = useMutation({
    mutationFn: () => testFn(),
    onSuccess: (r: any) => r?.ok ? toast.success(r.message) : toast.error(r?.message ?? "Test fehlgeschlagen"),
    onError: (e: any) => toast.error(e.message),
  });

  const webhookUrl = cfgQ.data?.webhook_url ?? "";

  return (
    <div className="space-y-4">
      <div>
        <h2 className="font-serif text-xl flex items-center gap-2"><Bot className="h-5 w-5" /> Virtueller Calling-Agent (Fonio.ai v3.1)</h2>
        <p className="text-xs text-muted-foreground">Outbound Lead-Qualifizierung, Inbound-Annahme & Voicemail über Fonio.</p>
      </div>

      <Card className="p-4 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <Label className="text-sm">Agent aktiv</Label>
            <p className="text-xs text-muted-foreground">Schaltet den virtuellen Agenten ein/aus.</p>
          </div>
          <Switch checked={form.is_active} onCheckedChange={(v) => setForm((f) => ({ ...f, is_active: v }))} />
        </div>

        <div className="grid sm:grid-cols-2 gap-3">
          <div>
            <Label>Fonio Agent-ID</Label>
            <Input value={form.fonio_agent_id} onChange={(e) => setForm((f) => ({ ...f, fonio_agent_id: e.target.value }))} placeholder="agt_..." />
          </div>
          <div>
            <Label>Telefonnummer (E.164)</Label>
            <Input value={form.phone_number} onChange={(e) => setForm((f) => ({ ...f, phone_number: e.target.value }))} placeholder="+49..." />
          </div>
          <div>
            <Label>Sprache</Label>
            <Input value={form.language} onChange={(e) => setForm((f) => ({ ...f, language: e.target.value }))} placeholder="de-DE" />
          </div>
          <div>
            <Label>Stimme</Label>
            <Input value={form.voice} onChange={(e) => setForm((f) => ({ ...f, voice: e.target.value }))} placeholder="z.B. anna" />
          </div>
        </div>

        <div className="grid sm:grid-cols-2 gap-3">
          <Toggle label="Outbound (Lead-Qualifizierung)" checked={form.use_outbound} onChange={(v) => setForm((f) => ({ ...f, use_outbound: v }))} />
          <Toggle label="Inbound (Annahme & Routing)" checked={form.use_inbound} onChange={(v) => setForm((f) => ({ ...f, use_inbound: v }))} />
          <Toggle label="Voicemail / Rückrufe" checked={form.use_voicemail} onChange={(v) => setForm((f) => ({ ...f, use_voicemail: v }))} />
          <Toggle label="Auto-Trigger bei neuen Leads" checked={form.auto_trigger_on_new_lead} onChange={(v) => setForm((f) => ({ ...f, auto_trigger_on_new_lead: v }))} />
        </div>

        <div>
          <Label>Begrüßungsskript</Label>
          <Textarea rows={3} value={form.greeting_script} onChange={(e) => setForm((f) => ({ ...f, greeting_script: e.target.value }))} placeholder="Guten Tag, mein Name ist..." />
        </div>

        <div>
          <Label>Qualifizierungsfragen (eine pro Zeile)</Label>
          <Textarea rows={5} value={questionsText} onChange={(e) => setQuestionsText(e.target.value)} placeholder={"Wie hoch ist die offene Forderung?\nWann benötigen Sie die Lösung?"} />
        </div>

        <div className="space-y-3 rounded-md border p-3 bg-muted/30">
          <div className="flex items-center gap-2 text-sm font-medium">
            <PhoneCall className="h-4 w-4" /> Voicemail-Drop
          </div>
          <p className="text-xs text-muted-foreground">
            Vordefinierte Mailbox-Nachricht — wird auf Knopfdruck im Power-Dialer gespielt, wenn der Lead nicht erreichbar ist.
            <br />
            <strong>So nutzt du es:</strong> Trage entweder eine direkte URL zu einer fertig
            aufgenommenen MP3/WAV-Datei ein (klingt am natürlichsten) <em>oder</em> einen
            Textbaustein, den Fonio per Sprachsynthese vorliest. Sobald gespeichert, erscheint im
            Call-Outcome-Dialog bei „Mailbox" / „Nicht erreichbar" der Button
            <em> „Voicemail-Drop senden"</em>.
          </p>
          <div>
            <Label>Audio-URL (optional, MP3/WAV)</Label>
            <Input value={form.voicemail_audio_url} onChange={(e) => setForm((f) => ({ ...f, voicemail_audio_url: e.target.value }))} placeholder="https://..." />
          </div>
          <div>
            <Label>Text-Nachricht (Fallback / TTS)</Label>
            <Textarea rows={3} value={form.voicemail_message} onChange={(e) => setForm((f) => ({ ...f, voicemail_message: e.target.value }))} placeholder="Guten Tag, hier ist ... Bitte rufen Sie uns zurück unter ..." />
          </div>
        </div>

        <div className="flex gap-2">
          <Button onClick={() => saveMut.mutate()} disabled={saveMut.isPending}>
            <Sparkles className="h-4 w-4 mr-2" /> Speichern
          </Button>
          <Button variant="outline" onClick={() => testMut.mutate()} disabled={testMut.isPending}>
            <CheckCircle2 className="h-4 w-4 mr-2" /> API testen
          </Button>
        </div>
      </Card>

      <Card className="p-4 space-y-2">
        <div className="flex items-center gap-2"><PhoneCall className="h-4 w-4" /> <span className="font-medium text-sm">Webhook-URL für Fonio</span></div>
        <p className="text-xs text-muted-foreground">In Fonio unter „Integrationen → Webhook" eintragen. Signaturheader: <code>X-Fonio-Signature</code> (HMAC-SHA256, Secret: FONIO_WEBHOOK_SECRET).</p>
        <div className="flex gap-2 items-center">
          <Input readOnly value={webhookUrl} className="font-mono text-xs" />
          <Button size="sm" variant="outline" onClick={() => { navigator.clipboard.writeText(webhookUrl); toast.success("Kopiert"); }}>
            <Copy className="h-4 w-4" />
          </Button>
        </div>
      </Card>

      <Card className="p-4">
        <h3 className="font-medium text-sm mb-2">Letzte Anrufe</h3>
        {callsQ.data?.calls?.length ? (
          <div className="space-y-2">
            {callsQ.data.calls.slice(0, 20).map((c: any) => (
              <div key={c.id} className="flex items-center justify-between text-xs border-b pb-1">
                <div className="flex items-center gap-2">
                  <Badge variant={c.direction === "inbound" ? "default" : "secondary"}>{c.direction}</Badge>
                  <span>{c.from_number || "—"} → {c.to_number || "—"}</span>
                  {c.is_voicemail && <Badge variant="outline">Voicemail</Badge>}
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant="outline">{c.status}</Badge>
                  <span className="text-muted-foreground">{formatDistanceToNow(new Date(c.created_at), { addSuffix: true, locale: de })}</span>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-xs text-muted-foreground flex items-center gap-1"><AlertTriangle className="h-3 w-3" /> Noch keine Anrufe protokolliert.</p>
        )}
      </Card>
    </div>
  );
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-center justify-between border rounded p-2">
      <Label className="text-sm">{label}</Label>
      <Switch checked={checked} onCheckedChange={onChange} />
    </div>
  );
}
