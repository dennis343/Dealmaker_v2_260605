import { useEffect, useRef, useState, useCallback } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Mic, Square, Play, Volume2, RefreshCw, CheckCircle2, AlertTriangle } from "lucide-react";
import { toast } from "sonner";

const LS_INPUT = "audio.preferred.input";
const LS_OUTPUT = "audio.preferred.output";

// Generates ~1.5s of pleasant sine sweep for output test
function makeTestTone(ctx: AudioContext): AudioBuffer {
  const duration = 1.4;
  const rate = ctx.sampleRate;
  const buf = ctx.createBuffer(1, Math.floor(duration * rate), rate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) {
    const t = i / rate;
    const freq = 440 + 220 * Math.sin(2 * Math.PI * 0.6 * t);
    const env = Math.min(1, t * 8) * Math.min(1, (duration - t) * 8);
    data[i] = 0.25 * env * Math.sin(2 * Math.PI * freq * t);
  }
  return buf;
}

export function AudioDeviceTester() {
  const [inputs, setInputs] = useState<MediaDeviceInfo[]>([]);
  const [outputs, setOutputs] = useState<MediaDeviceInfo[]>([]);
  const [selectedInput, setSelectedInput] = useState<string>("");
  const [selectedOutput, setSelectedOutput] = useState<string>("");
  const [permission, setPermission] = useState<"unknown" | "granted" | "denied">("unknown");
  const [level, setLevel] = useState(0); // 0..1
  const [recording, setRecording] = useState(false);
  const [recordedUrl, setRecordedUrl] = useState<string | null>(null);
  const [supportsSinkId, setSupportsSinkId] = useState(false);

  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const rafRef = useRef<number | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const playbackRef = useRef<HTMLAudioElement | null>(null);
  const tonePlayerRef = useRef<HTMLAudioElement | null>(null);

  const loadDevices = useCallback(async () => {
    try {
      const list = await navigator.mediaDevices.enumerateDevices();
      setInputs(list.filter((d) => d.kind === "audioinput"));
      setOutputs(list.filter((d) => d.kind === "audiooutput"));
    } catch (e: any) {
      toast.error("Geräte konnten nicht geladen werden", { description: e?.message });
    }
  }, []);

  useEffect(() => {
    setSupportsSinkId(typeof (HTMLMediaElement.prototype as any).setSinkId === "function");
    setSelectedInput(localStorage.getItem(LS_INPUT) ?? "");
    setSelectedOutput(localStorage.getItem(LS_OUTPUT) ?? "");
    loadDevices();
    const handler = () => loadDevices();
    navigator.mediaDevices?.addEventListener?.("devicechange", handler);
    return () => navigator.mediaDevices?.removeEventListener?.("devicechange", handler);
  }, [loadDevices]);

  const stopMonitoring = useCallback(() => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    analyserRef.current?.disconnect();
    analyserRef.current = null;
    if (audioCtxRef.current?.state !== "closed") audioCtxRef.current?.close().catch(() => {});
    audioCtxRef.current = null;
    setLevel(0);
  }, []);

  const startMonitoring = useCallback(async () => {
    stopMonitoring();
    try {
      const constraints: MediaStreamConstraints = {
        audio: selectedInput ? { deviceId: { exact: selectedInput } } : true,
      };
      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      setPermission("granted");
      streamRef.current = stream;
      const ctx = new AudioContext();
      audioCtxRef.current = ctx;
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      src.connect(analyser);
      analyserRef.current = analyser;
      const buf = new Uint8Array(analyser.fftSize);
      const tick = () => {
        analyser.getByteTimeDomainData(buf);
        let peak = 0;
        for (let i = 0; i < buf.length; i++) {
          const v = Math.abs(buf[i] - 128) / 128;
          if (v > peak) peak = v;
        }
        setLevel(peak);
        rafRef.current = requestAnimationFrame(tick);
      };
      tick();
      // Refresh device labels (now allowed after permission)
      loadDevices();
    } catch (e: any) {
      setPermission("denied");
      toast.error("Mikrofonzugriff verweigert", { description: e?.message });
    }
  }, [selectedInput, stopMonitoring, loadDevices]);

  useEffect(() => () => stopMonitoring(), [stopMonitoring]);

  const onSelectInput = (id: string) => {
    setSelectedInput(id);
    localStorage.setItem(LS_INPUT, id);
    if (streamRef.current) startMonitoring();
  };

  const onSelectOutput = async (id: string) => {
    setSelectedOutput(id);
    localStorage.setItem(LS_OUTPUT, id);
    if (playbackRef.current && supportsSinkId) {
      try {
        await (playbackRef.current as any).setSinkId(id);
      } catch {}
    }
  };

  const startRecording = async () => {
    if (!streamRef.current) await startMonitoring();
    const stream = streamRef.current;
    if (!stream) return;
    chunksRef.current = [];
    const rec = new MediaRecorder(stream);
    rec.ondataavailable = (e) => e.data.size > 0 && chunksRef.current.push(e.data);
    rec.onstop = () => {
      const blob = new Blob(chunksRef.current, { type: "audio/webm" });
      const url = URL.createObjectURL(blob);
      if (recordedUrl) URL.revokeObjectURL(recordedUrl);
      setRecordedUrl(url);
    };
    recorderRef.current = rec;
    rec.start();
    setRecording(true);
    setTimeout(() => {
      if (rec.state === "recording") {
        rec.stop();
        setRecording(false);
      }
    }, 4000);
  };

  const stopRecording = () => {
    recorderRef.current?.stop();
    setRecording(false);
  };

  const playRecorded = async () => {
    if (!recordedUrl) return;
    const audio = playbackRef.current ?? new Audio();
    playbackRef.current = audio;
    audio.src = recordedUrl;
    if (supportsSinkId && selectedOutput) {
      try { await (audio as any).setSinkId(selectedOutput); } catch {}
    }
    audio.play().catch((e) => toast.error("Wiedergabe fehlgeschlagen", { description: e.message }));
  };

  const playTestTone = async () => {
    try {
      const ctx = new AudioContext();
      const buf = makeTestTone(ctx);
      // Render to wav blob via OfflineAudioContext for sinkId routing
      const offline = new OfflineAudioContext(1, buf.length, ctx.sampleRate);
      const src = offline.createBufferSource();
      src.buffer = buf;
      src.connect(offline.destination);
      src.start();
      const rendered = await offline.startRendering();
      ctx.close();

      const wav = audioBufferToWav(rendered);
      const url = URL.createObjectURL(new Blob([wav], { type: "audio/wav" }));
      const audio = tonePlayerRef.current ?? new Audio();
      tonePlayerRef.current = audio;
      audio.src = url;
      if (supportsSinkId && selectedOutput) {
        try { await (audio as any).setSinkId(selectedOutput); } catch {}
      }
      audio.onended = () => URL.revokeObjectURL(url);
      await audio.play();
    } catch (e: any) {
      toast.error("Testton fehlgeschlagen", { description: e?.message });
    }
  };

  const levelPct = Math.min(100, Math.round(level * 140));

  return (
    <Card className="p-5 space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-medium">Mikrofon & Lautsprecher testen</h3>
          <p className="text-sm text-muted-foreground">
            Wähle dein bevorzugtes Eingabegerät (Mikrofon) und Ausgabegerät (Kopfhörer/Lautsprecher) und prüfe sie mit einem Probeton oder einer Testaufnahme.
          </p>
        </div>
        <Button variant="ghost" size="sm" onClick={loadDevices} title="Geräteliste aktualisieren">
          <RefreshCw className="h-4 w-4" />
        </Button>
      </div>

      <div className="grid sm:grid-cols-2 gap-4">
        {/* Mic */}
        <div className="space-y-2">
          <Label className="flex items-center gap-2"><Mic className="h-4 w-4" /> Mikrofon</Label>
          <Select value={selectedInput || "default"} onValueChange={(v) => onSelectInput(v === "default" ? "" : v)}>
            <SelectTrigger><SelectValue placeholder="Standard-Mikrofon" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="default">Standard-Mikrofon</SelectItem>
              {inputs.filter((d) => d.deviceId && d.deviceId !== "default").map((d) => (
                <SelectItem key={d.deviceId} value={d.deviceId}>
                  {d.label || `Mikrofon ${d.deviceId.slice(0, 6)}`}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <div className="space-y-2 pt-1">
            <div className="h-3 w-full rounded-full bg-muted overflow-hidden">
              <div
                className="h-full transition-[width] duration-75"
                style={{
                  width: `${levelPct}%`,
                  background: levelPct > 80 ? "hsl(var(--destructive))" : "hsl(var(--primary))",
                }}
              />
            </div>
            <div className="flex flex-wrap gap-2">
              {!streamRef.current ? (
                <Button size="sm" onClick={startMonitoring}>
                  <Mic className="h-4 w-4 mr-2" /> Pegel prüfen
                </Button>
              ) : (
                <Button size="sm" variant="outline" onClick={stopMonitoring}>
                  <Square className="h-4 w-4 mr-2" /> Stop
                </Button>
              )}
              {!recording ? (
                <Button size="sm" variant="secondary" onClick={startRecording}>
                  <Mic className="h-4 w-4 mr-2" /> 4s aufnehmen
                </Button>
              ) : (
                <Button size="sm" variant="destructive" onClick={stopRecording}>
                  <Square className="h-4 w-4 mr-2" /> Aufnahme stoppen
                </Button>
              )}
              {recordedUrl && (
                <Button size="sm" variant="outline" onClick={playRecorded}>
                  <Play className="h-4 w-4 mr-2" /> Aufnahme abspielen
                </Button>
              )}
            </div>
            {permission === "denied" && (
              <p className="text-xs text-destructive flex items-center gap-1">
                <AlertTriangle className="h-3 w-3" /> Mikrofonzugriff verweigert. Bitte in den Browser-Einstellungen erlauben.
              </p>
            )}
            {permission === "granted" && (
              <p className="text-xs text-muted-foreground flex items-center gap-1">
                <CheckCircle2 className="h-3 w-3 text-emerald-500" /> Mikrofon aktiv – sprich kurz, der Balken sollte ausschlagen.
              </p>
            )}
          </div>
        </div>

        {/* Speaker */}
        <div className="space-y-2">
          <Label className="flex items-center gap-2"><Volume2 className="h-4 w-4" /> Lautsprecher / Kopfhörer</Label>
          <Select
            value={selectedOutput || "default"}
            onValueChange={(v) => onSelectOutput(v === "default" ? "" : v)}
            disabled={!supportsSinkId}
          >
            <SelectTrigger>
              <SelectValue placeholder="Standard-Ausgabe" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="default">Standard-Ausgabe</SelectItem>
              {outputs.filter((d) => d.deviceId && d.deviceId !== "default").map((d) => (
                <SelectItem key={d.deviceId} value={d.deviceId}>
                  {d.label || `Ausgabe ${d.deviceId.slice(0, 6)}`}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {!supportsSinkId && (
            <p className="text-xs text-muted-foreground">
              Dein Browser unterstützt keine Auswahl des Ausgabegeräts. Wechsle das Gerät in den System-Einstellungen.
            </p>
          )}
          <div className="pt-1">
            <Button size="sm" onClick={playTestTone}>
              <Play className="h-4 w-4 mr-2" /> Testton abspielen
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            Spielt einen kurzen Sinus-Sweep auf dem ausgewählten Ausgabegerät ab.
          </p>
        </div>
      </div>
    </Card>
  );
}

// Minimal AudioBuffer → WAV (PCM 16) encoder
function audioBufferToWav(buf: AudioBuffer): ArrayBuffer {
  const numCh = buf.numberOfChannels;
  const sr = buf.sampleRate;
  const samples = buf.length * numCh;
  const ab = new ArrayBuffer(44 + samples * 2);
  const view = new DataView(ab);
  const write = (o: number, s: string) => { for (let i = 0; i < s.length; i++) view.setUint8(o + i, s.charCodeAt(i)); };
  write(0, "RIFF");
  view.setUint32(4, 36 + samples * 2, true);
  write(8, "WAVE"); write(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numCh, true);
  view.setUint32(24, sr, true);
  view.setUint32(28, sr * numCh * 2, true);
  view.setUint16(32, numCh * 2, true);
  view.setUint16(34, 16, true);
  write(36, "data");
  view.setUint32(40, samples * 2, true);
  let offset = 44;
  const channels: Float32Array[] = [];
  for (let c = 0; c < numCh; c++) channels.push(buf.getChannelData(c));
  for (let i = 0; i < buf.length; i++) {
    for (let c = 0; c < numCh; c++) {
      let s = Math.max(-1, Math.min(1, channels[c][i]));
      view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      offset += 2;
    }
  }
  return ab;
}
