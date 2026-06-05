// DemoModeBanner — schmaler Hinweisstreifen für eingeloggte Demo-User.
// Erinnert sichtbar daran, dass dies eine Demo-Umgebung ist, und bietet
// Ein-Klick-Aktionen: Tour neu starten und Demo-Daten zurücksetzen.
//
// Bewusst kompakt gehalten, damit er weder die Sidebar noch den Hauptinhalt
// dominiert. Auf Mobile reduziert sich der Text auf das Wesentliche.
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Sparkles, RotateCcw, PlayCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/auth";
import { useIsDemoUser } from "@/hooks/useIsDemoUser";
import { startDemoUserTour, DEMO_TOUR_KEY } from "@/components/DemoUserTour";
import { resetDemoEnvironment, resetFeatureTour } from "@/lib/feature-tour.functions";
import { DemoSalesInquiryDialog } from "@/components/DemoSalesInquiryDialog";
import { Sparkles as SparkIcon } from "lucide-react";

export function DemoModeBanner() {
  const isDemo = useIsDemoUser();
  const { membership } = useAuth();
  const qc = useQueryClient();
  const reset = useServerFn(resetDemoEnvironment);
  const resetTour = useServerFn(resetFeatureTour);
  const [busy, setBusy] = useState<"tour" | "data" | null>(null);

  const resetData = useMutation({
    mutationFn: async () => {
      if (!membership?.organization_id) throw new Error("Keine Organisation aktiv.");
      return reset({ data: { organizationId: membership.organization_id } });
    },
    onMutate: () => setBusy("data"),
    onSuccess: (r) => {
      toast.success(
        `Demo-Umgebung zurückgesetzt — ${r.tours_reset} Touren · ${r.notes_deleted} Notizen · ${r.tasks_deleted} Aufgaben.`,
      );
      qc.invalidateQueries();
    },
    onError: (e: unknown) => toast.error(e instanceof Error ? e.message : "Reset fehlgeschlagen."),
    onSettled: () => setBusy(null),
  });

  if (!isDemo) return null;

  const restartTour = async () => {
    setBusy("tour");
    try {
      await resetTour({ data: { tourKey: DEMO_TOUR_KEY } });
      qc.invalidateQueries({ queryKey: ["feature-tour", DEMO_TOUR_KEY] });
      startDemoUserTour();
      toast.success("Tour neu gestartet.");
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Tour konnte nicht neu gestartet werden.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div
      role="status"
      className="flex items-center gap-2 border-b border-amber-300/60 bg-amber-50 px-3 py-1.5 text-amber-900 dark:border-amber-700/40 dark:bg-amber-950/30 dark:text-amber-200"
    >
      <Sparkles className="h-3.5 w-3.5 shrink-0" />
      <div className="text-[11px] sm:text-xs leading-tight min-w-0 flex-1">
        <span className="font-semibold">Demo-Modus aktiv.</span>{" "}
        <span className="hidden sm:inline">
          Du arbeitest mit Beispieldaten. Änderungen werden beim Reset entfernt.
        </span>
        <span className="sm:hidden">Beispieldaten — Reset entfernt deine Änderungen.</span>
      </div>
      <div className="flex items-center gap-1 shrink-0">
        <DemoSalesInquiryDialog
          trigger={
            <Button
              size="sm"
              className="h-6 px-2 text-[10px] gap-1 bg-amber-900 text-amber-50 hover:bg-amber-800 dark:bg-amber-200 dark:text-amber-950 dark:hover:bg-amber-100"
            >
              <SparkIcon className="h-3 w-3" />
              <span className="hidden sm:inline">Ich will auch sowas</span>
              <span className="sm:hidden">Anfragen</span>
            </Button>
          }
        />
        <Button
          size="sm"
          variant="ghost"
          className="h-6 px-2 text-[10px] gap-1 text-amber-900 hover:bg-amber-100 dark:text-amber-200 dark:hover:bg-amber-900/40"
          onClick={restartTour}
          disabled={busy !== null}
        >
          <PlayCircle className="h-3 w-3" />
          <span className="hidden sm:inline">Tour neu starten</span>
          <span className="sm:hidden">Tour</span>
        </Button>
        <Button
          size="sm"
          variant="ghost"
          className="h-6 px-2 text-[10px] gap-1 text-amber-900 hover:bg-amber-100 dark:text-amber-200 dark:hover:bg-amber-900/40"
          onClick={() => {
            if (window.confirm("Demo-Daten wirklich zurücksetzen? Notizen, Aufgaben und Feedback der Demo-User gehen verloren.")) {
              resetData.mutate();
            }
          }}
          disabled={busy !== null || !membership?.organization_id}
        >
          <RotateCcw className={`h-3 w-3 ${busy === "data" ? "animate-spin" : ""}`} />
          <span className="hidden sm:inline">Daten zurücksetzen</span>
          <span className="sm:hidden">Reset</span>
        </Button>
      </div>
    </div>
  );
}
