// Verwaltet den Screen-Capture-Stream während eines Videocalls.
// Verwendet die Browser Screen Capture API — erfordert explizite Nutzererlaubnis.
// Frames werden NICHT gespeichert — sie werden nur live an die KI gestreamt.

export class ScreenCaptureManager {
  private stream: MediaStream | null = null;
  private intervalId: number | null = null;
  private onFrame: (base64: string) => void;
  private intervalSeconds: number;
  private onEnded?: () => void;

  constructor(onFrame: (base64: string) => void, intervalSeconds = 8, onEnded?: () => void) {
    this.onFrame = onFrame;
    this.intervalSeconds = intervalSeconds;
    this.onEnded = onEnded;
  }

  /** Startet Screen-Capture — triggert Browser-Permission-Dialog. */
  async start(): Promise<boolean> {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getDisplayMedia) {
      return false;
    }
    try {
      this.stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: 1 },
        audio: false,
      });
      this.stream.getVideoTracks()[0]?.addEventListener("ended", () => {
        this.stop();
        this.onEnded?.();
      });
      this.intervalId = window.setInterval(() => {
        void this.captureFrame();
      }, this.intervalSeconds * 1000);
      // erster Frame schnell
      window.setTimeout(() => { void this.captureFrame(); }, 1500);
      return true;
    } catch (err) {
      // Erlaubnis verweigert oder Browser unterstützt es nicht — kein Fehler werfen.
      console.warn("[ScreenCapture] nicht verfügbar:", err);
      return false;
    }
  }

  stop() {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
  }

  isActive(): boolean {
    return this.stream !== null && this.stream.getVideoTracks()[0]?.readyState === "live";
  }

  private async captureFrame() {
    if (!this.stream) return;
    const track = this.stream.getVideoTracks()[0];
    if (!track || track.readyState !== "live") return;
    try {
      // ImageCapture ist in Safari ggf. nicht verfügbar — Fallback via Video-Element.
      // @ts-ignore
      const ImageCaptureCtor = typeof ImageCapture !== "undefined" ? ImageCapture : null;
      let bitmap: ImageBitmap | null = null;
      if (ImageCaptureCtor) {
        const cap = new ImageCaptureCtor(track);
        bitmap = await cap.grabFrame();
      } else {
        bitmap = await this.grabViaVideo();
      }
      if (!bitmap) return;
      const canvas = document.createElement("canvas");
      const maxW = 1280;
      canvas.width = Math.min(bitmap.width, maxW);
      canvas.height = Math.round(canvas.width * (bitmap.height / bitmap.width));
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const base64 = canvas.toDataURL("image/jpeg", 0.7).split(",")[1];
      if (base64) this.onFrame(base64);
    } catch {
      // ignore
    }
  }

  private async grabViaVideo(): Promise<ImageBitmap | null> {
    if (!this.stream) return null;
    return new Promise((resolve) => {
      const video = document.createElement("video");
      video.muted = true;
      video.srcObject = this.stream;
      video.onloadedmetadata = async () => {
        await video.play().catch(() => {});
        try {
          const bm = await createImageBitmap(video);
          resolve(bm);
        } catch {
          resolve(null);
        }
      };
    });
  }
}
