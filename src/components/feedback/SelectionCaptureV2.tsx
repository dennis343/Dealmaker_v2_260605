import { useEffect, useRef, useState, type PointerEvent } from "react";
import { Button } from "@/components/ui/button";
import { Check, Loader2, MousePointer2, X } from "lucide-react";

type SelectionRect = { x: number; y: number; w: number; h: number };

interface SelectionCaptureV2Props {
  onConfirm: (croppedBlob: Blob) => void;
  onCancel: () => void;
}

const MIN_SIZE = 12;

function normalizeRect(start: { x: number; y: number }, end: { x: number; y: number }): SelectionRect {
  return {
    x: Math.min(start.x, end.x),
    y: Math.min(start.y, end.y),
    w: Math.abs(end.x - start.x),
    h: Math.abs(end.y - start.y),
  };
}

/**
 * Direkt-auf-der-Seite-Auswahl mit kräftigem Rahmen, Eckmarkern und
 * Live-Größenlabel — auch unter Windows klar sichtbar. Erst nach Bestätigung
 * wird die Seite mit modern-screenshot fotografiert und der gewählte Bereich
 * pixelgenau zugeschnitten.
 */
export function SelectionCaptureV2({ onConfirm, onCancel }: SelectionCaptureV2Props) {
  const [rect, setRect] = useState<SelectionRect | null>(null);
  const [drawing, setDrawing] = useState(false);
  const [busy, setBusy] = useState(false);
  const startRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const previousCursor = document.body.style.cursor;
    const previousUserSelect = document.body.style.userSelect;
    document.body.style.cursor = "crosshair";
    document.body.style.userSelect = "none";

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy) onCancel();
    };

    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.cursor = previousCursor;
      document.body.style.userSelect = previousUserSelect;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [busy, onCancel]);

  const pointFromEvent = (event: PointerEvent<HTMLDivElement>) => ({
    x: Math.max(0, Math.min(window.innerWidth, event.clientX)),
    y: Math.max(0, Math.min(window.innerHeight, event.clientY)),
  });

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (busy || event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const point = pointFromEvent(event);
    startRef.current = point;
    setRect({ x: point.x, y: point.y, w: 0, h: 0 });
    setDrawing(true);
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!drawing || !startRef.current || busy) return;
    event.preventDefault();
    setRect(normalizeRect(startRef.current, pointFromEvent(event)));
  };

  const handlePointerUp = (event: PointerEvent<HTMLDivElement>) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    setDrawing(false);
  };

  const confirm = async () => {
    if (!rect || rect.w < MIN_SIZE || rect.h < MIN_SIZE) return;
    setBusy(true);
    try {
      await new Promise((resolve) => window.setTimeout(resolve, 80));
      const { domToPng } = await import("modern-screenshot");
      const doc = document.documentElement;
      const captureWidth = Math.max(doc.scrollWidth, doc.clientWidth);
      const captureHeight = Math.max(doc.scrollHeight, doc.clientHeight);
      const dataUrl = await domToPng(doc, {
        scale: Math.min(window.devicePixelRatio || 1, 2),
        width: captureWidth,
        height: captureHeight,
        backgroundColor: getComputedStyle(document.body).backgroundColor || "#ffffff",
        filter: (node) => {
          if (!(node instanceof HTMLElement)) return true;
          return (
            !node.dataset.screenshotHide &&
            !node.closest("[data-feedback-selection-v2]")
          );
        },
      });

      const img = new Image();
      img.onload = () => {
        const scaleX = img.naturalWidth / captureWidth;
        const scaleY = img.naturalHeight / captureHeight;
        const sx = Math.round((rect.x + window.scrollX) * scaleX);
        const sy = Math.round((rect.y + window.scrollY) * scaleY);
        const sw = Math.max(1, Math.round(rect.w * scaleX));
        const sh = Math.max(1, Math.round(rect.h * scaleY));
        const canvas = document.createElement("canvas");
        canvas.width = sw;
        canvas.height = sh;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          setBusy(false);
          return;
        }
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
        canvas.toBlob((blob) => {
          setBusy(false);
          if (blob) onConfirm(blob);
        }, "image/png");
      };
      img.onerror = () => setBusy(false);
      img.src = dataUrl;
    } catch (error) {
      console.error("selection capture v2 failed", error);
      setBusy(false);
    }
  };

  const canConfirm = !!rect && rect.w >= MIN_SIZE && rect.h >= MIN_SIZE;

  return (
    <div
      data-feedback-selection-v2
      className="fixed inset-0 z-[110] touch-none select-none"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
    >
      <div className="pointer-events-none fixed left-1/2 top-4 z-[112] w-[min(92vw,560px)] -translate-x-1/2 rounded-md border border-border bg-card/95 px-3 py-2 text-center text-xs font-medium text-foreground shadow-lg backdrop-blur">
        <MousePointer2 className="mr-1.5 inline h-3.5 w-3.5" />
        Ziehe direkt auf der Seite den Bereich auf, der im Bugreport landen soll.
      </div>

      {rect && rect.w > 0 && rect.h > 0 ? (
        <>
          <div className="pointer-events-none fixed left-0 right-0 top-0 bg-foreground/60" style={{ height: rect.y }} />
          <div className="pointer-events-none fixed bottom-0 left-0 right-0 bg-foreground/60" style={{ top: rect.y + rect.h }} />
          <div className="pointer-events-none fixed bg-foreground/60" style={{ left: 0, top: rect.y, width: rect.x, height: rect.h }} />
          <div className="pointer-events-none fixed right-0 bg-foreground/60" style={{ left: rect.x + rect.w, top: rect.y, height: rect.h }} />
          <div
            className="pointer-events-none fixed rounded-[3px]"
            style={{
              left: rect.x,
              top: rect.y,
              width: rect.w,
              height: rect.h,
              border: "4px solid hsl(var(--primary))",
              outline: "3px solid hsl(var(--background))",
              boxShadow:
                "0 0 0 6px color-mix(in oklab, hsl(var(--primary)) 35%, transparent), 0 0 34px color-mix(in oklab, hsl(var(--primary)) 55%, transparent)",
            }}
          >
            <div className="absolute -left-1 -top-9 rounded-md bg-primary px-2 py-1 text-xs font-semibold text-primary-foreground shadow-lg">
              Aufnahmebereich · {Math.round(rect.w)} × {Math.round(rect.h)} px
            </div>
            {[
              "-left-2 -top-2",
              "-right-2 -top-2",
              "-bottom-2 -left-2",
              "-bottom-2 -right-2",
            ].map((position) => (
              <span key={position} className={`absolute h-5 w-5 rounded-full border-2 border-background bg-primary shadow-lg ${position}`} />
            ))}
          </div>
        </>
      ) : (
        <div className="pointer-events-none fixed inset-0 bg-foreground/25" />
      )}

      <div
        className="fixed bottom-4 left-1/2 z-[112] flex w-[min(92vw,460px)] -translate-x-1/2 flex-wrap justify-center gap-2 rounded-md border border-border bg-card/95 p-2 shadow-xl backdrop-blur"
        onPointerDown={(event) => event.stopPropagation()}
      >
        <Button type="button" variant="outline" size="sm" onClick={onCancel} disabled={busy} className="gap-1.5">
          <X className="h-4 w-4" /> Abbrechen
        </Button>
        <Button type="button" size="sm" onClick={confirm} disabled={!canConfirm || busy} className="gap-1.5">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
          Auswahl übernehmen
        </Button>
      </div>
    </div>
  );
}
