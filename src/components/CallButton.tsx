import { Phone, Copy, ExternalLink, PhoneForwarded } from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { cn } from "@/lib/utils";
import { useAuth } from "@/lib/auth";
import { buildCallUrl, loadTelephonyConfig } from "@/lib/telephony";
import { useActiveCall, type CallType } from "@/lib/active-call";
import { logCallStart } from "@/lib/call-logging";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { CallSetupDialog } from "@/components/CallSetupDialog";
import { getOrgCentralFromNumber, initiateTelephonyCall } from "@/lib/telephony-api.functions";
import { showTelephonyCallError } from "@/lib/telephony-error-toast";
import { logCallBlockEvent } from "@/lib/call-audit.functions";
import { useCentralFrom } from "@/lib/use-central-from";
import { toast } from "sonner";

interface Props {
  phone?: string | null;
  size?: "sm" | "md";
  className?: string;
  label?: string;
  caseId?: string | null;
  contactId?: string | null;
}

export function CallButton({ phone, size = "sm", className, label, caseId, contactId }: Props) {
  const { membership, user } = useAuth();
  const { startCall, updateActive } = useActiveCall();
  const qc = useQueryClient();
  const orgId = membership?.organization_id;
  const [open, setOpen] = useState(false);
  const [setupOpen, setSetupOpen] = useState(false);
  const [pendingProvider, setPendingProvider] = useState<string | null>(null);
  const [useCentral, setUseCentral] = useCentralFrom();
  const { data: cfg } = useQuery({
    queryKey: ["telephony", orgId],
    enabled: !!orgId,
    queryFn: () => loadTelephonyConfig(orgId!),
    staleTime: 5 * 60 * 1000,
  });
  const fetchCentral = useServerFn(getOrgCentralFromNumber);
  const initiateCall = useServerFn(initiateTelephonyCall);
  const logBlock = useServerFn(logCallBlockEvent);
  const { data: central } = useQuery({
    queryKey: ["org-central-from", orgId],
    enabled: !!orgId,
    queryFn: () => fetchCentral(),
    staleTime: 60 * 1000,
  });
  if (!phone) return null;

  const e164 = phone.replace(/[^\d+]/g, "");
  const providerHref = buildCallUrl(cfg, phone);
  const isProtocolHandler = cfg?.provider && cfg.provider !== "tel";
  const centralAvailable = !!central?.available;
  const willUseCentral = centralAvailable && useCentral;
  // Hinweis-Status: zentrale Nummer ist konfiguriert, aber API-Integration ist (noch) nicht aktiv.
  const centralPendingApi = !!central?.enabled && !central?.is_active;
  const centralLabelShort = central?.label || central?.number || "Org-Nummer";

  // Öffnet erst den Setup-Dialog (Anruftyp + Skript), dann Provider-URL + ActiveCall.
  const requestCall = (providerOverride?: string) => {
    setPendingProvider(providerOverride ?? cfg?.provider ?? "tel");
    setSetupOpen(true);
  };

  const finalizeCall = async (chosen: { callType: CallType; scriptId: string | null }) => {
    const provider = pendingProvider ?? cfg?.provider ?? "tel";
    setPendingProvider(null);

    // Vorab-Check: Wenn Vertriebler die zentrale Nummer aktiviert hat, aber die Telefonie-API
    // (noch) nicht eingerichtet ist, frühzeitig dezent informieren statt stillem Fehlschlag.
    if (useCentral && !centralAvailable) {
      const reason = centralPendingApi ? "central_pending_api" : "central_unavailable";
      const navHint = "Administration → Telefonie → API aktivieren";
      if (centralPendingApi) {
        toast.error(`Zentrale Nummer ist hinterlegt, aber die Telefonie-API ist noch nicht aktiv. Bitte unter ${navHint}.`);
      } else {
        toast.error(`Zentrale Org-Nummer ist nicht verfügbar. Pfad: ${navHint}.`);
      }
      // Fire-and-forget Audit-Log – Fehler darf den UI-Flow nicht blockieren.
      try {
        await logBlock({
          data: {
            reason,
            central_enabled: !!central?.enabled,
            central_api_active: !!central?.is_active,
            central_label: central?.label ?? null,
            central_number: central?.number ?? null,
            page_path: typeof window !== "undefined" ? window.location.pathname : null,
            user_agent: typeof navigator !== "undefined" ? navigator.userAgent.slice(0, 500) : null,
          },
        });
      } catch { /* ignore */ }
      return;
    }

    let callActivityId: string | null = null;
    if (orgId && caseId) {
      callActivityId = await logCallStart({
        organizationId: orgId,
        userId: user?.id ?? null,
        caseId,
        contactId: contactId ?? null,
        phone: e164,
        provider,
      });
      if (callActivityId) {
        qc.invalidateQueries({ queryKey: ["calls", caseId] });
        qc.invalidateQueries({ queryKey: ["lead", caseId] });
      }
    }
    startCall({
      phone: e164,
      caseId: caseId ?? null,
      contactId: contactId ?? null,
      callActivityId,
      callType: chosen.callType,
      scriptId: chosen.scriptId,
    });
    if (willUseCentral) {
      try {
        const res: any = await initiateCall({
          data: { case_id: caseId ?? null, contact_id: contactId ?? null, to_number: e164, use_central_from: true },
        });
        if (res?.ok) {
          if (res?.telephony_call?.id) updateActive({ telephonyCallId: res.telephony_call.id });
          toast.success(`Anruf über zentrale Nummer (${centralLabelShort}) wird aufgebaut`);
        } else {
          showTelephonyCallError(res);
        }
      } catch (e: any) {
        toast.error(e?.message ?? "Telefonie-Fehler");
      }
      return;
    }
    if (isProtocolHandler && providerHref) {
      window.location.href = providerHref;
    } else if (provider === "tel") {
      window.location.href = `tel:${e164}`;
    } else if (provider === "custom") {
      window.location.href = `callto:${e164}`;
    }
  };

  // Kompakter Toggle für Tabellen-/Listenansichten:
  // - Feste Breite (kein Layout-Shift), klare Tooltips, konsistente Labeling-Regel:
  //   inaktiv  → nur Icon, Tooltip nennt zentrale Nummer
  //   aktiv    → Icon + "Zentral", Tooltip zeigt aktuelle zentrale Nummer
  // - Pending-Variante: zentrale Nummer hinterlegt, aber API noch nicht aktiv → dezent gelb, klickbar mit Hinweis.
  const showCentralSlot = centralAvailable || centralPendingApi;
  const CentralToggle = showCentralSlot ? (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        e.preventDefault();
        if (!centralAvailable) {
          toast.message("Zentrale Nummer noch nicht aktiv", {
            description: "Telefonie-API unter Administration → Telefonie aktivieren, dann ist Umschalten möglich.",
          });
          return;
        }
        setUseCentral((v: boolean) => !v);
        toast.message(useCentral ? "Eigene Nummer aktiv" : `Zentrale Nummer aktiv (${centralLabelShort})`);
      }}
      title={
        !centralAvailable
          ? `Zentrale Nummer ${centralLabelShort} ist hinterlegt, aber die Telefonie-API ist noch nicht aktiv.`
          : useCentral
            ? `Zentrale Nummer aktiv: ${centralLabelShort}. Klicken zum Zurückschalten auf eigene Nummer.`
            : `Auf zentrale Org-Nummer umschalten (${centralLabelShort}) – z. B. wenn die eigene Nummer geblockt wird.`
      }
      aria-pressed={useCentral}
      aria-label={useCentral ? "Zentrale Nummer aktiv – zurück auf eigene Nummer" : "Auf zentrale Nummer umschalten"}
      className={cn(
        "inline-flex items-center justify-center gap-1 rounded-md border text-[10px] leading-none transition-colors shrink-0",
        useCentral
          ? "h-6 w-[72px] px-1.5 border-primary text-primary bg-primary/10"
          : !centralAvailable
            ? "h-6 w-6 border-amber-300 text-amber-600 hover:bg-amber-50"
            : "h-6 w-6 border-border text-muted-foreground hover:bg-accent hover:text-foreground",
      )}
    >
      <PhoneForwarded className="h-3 w-3" />
      {useCentral && <span>Zentral</span>}
    </button>
  ) : null;

  if (isProtocolHandler) {
    return (
      <>
        <span className="inline-flex items-center gap-1">
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); e.preventDefault(); requestCall(); }}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md border border-border bg-background hover:bg-accent text-foreground transition-colors",
              willUseCentral && "border-primary text-primary",
              size === "sm" ? "px-2 py-1 text-xs" : "px-3 py-1.5 text-sm",
              className,
            )}
            title={willUseCentral ? `Anrufen über zentrale Nummer (${central?.label ?? central?.number})` : `Anrufen: ${phone}`}
          >
            <Phone className={size === "sm" ? "h-3 w-3" : "h-4 w-4"} />
            {label ?? phone}
          </button>
          {CentralToggle}
        </span>
        {orgId && (
          <CallSetupDialog
            open={setupOpen}
            onOpenChange={setSetupOpen}
            organizationId={orgId}
            caseId={caseId ?? null}
            contactId={contactId ?? null}
            phone={phone}
            onConfirm={finalizeCall}
          />
        )}
      </>
    );
  }

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(e164);
      toast.success("Nummer kopiert");
      setOpen(false);
    } catch {
      toast.error("Konnte Nummer nicht kopieren");
    }
  };

  return (
    <>
      <span className="inline-flex items-center gap-1">
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <button
              type="button"
              onClick={(e) => e.stopPropagation()}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-md border border-border bg-background hover:bg-accent text-foreground transition-colors",
                willUseCentral && "border-primary text-primary",
                size === "sm" ? "px-2 py-1 text-xs" : "px-3 py-1.5 text-sm",
                className,
              )}
              title={willUseCentral ? `Anrufen über zentrale Nummer (${central?.label ?? central?.number})` : `Anrufen: ${phone}`}
            >
              <Phone className={size === "sm" ? "h-3 w-3" : "h-4 w-4"} />
              {label ?? phone}
            </button>
          </PopoverTrigger>
          <PopoverContent className="w-64 p-2" onClick={(e) => e.stopPropagation()}>
            <div className="px-2 py-1.5 text-xs text-muted-foreground">
              Anrufen über
              <div className="font-medium text-foreground mt-0.5">{phone}</div>
              {willUseCentral && (
                <div className="mt-1 text-[11px] text-primary">Zentrale Nummer aktiv: {centralLabelShort}</div>
              )}
              {centralPendingApi && !centralAvailable && (
                <div className="mt-1 text-[11px] text-amber-600">
                  Zentrale Nummer hinterlegt, aber Telefonie-API noch nicht aktiv.
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={copy}
              className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-accent text-left"
            >
              <Copy className="h-4 w-4" /> Nummer kopieren
            </button>
            <button
              type="button"
              onClick={() => { requestCall("tel"); setOpen(false); }}
              className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-accent text-left"
            >
              <ExternalLink className="h-4 w-4" /> Standard-Telefon-App (tel:)
            </button>
            <button
              type="button"
              onClick={() => { requestCall("custom"); setOpen(false); }}
              className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-accent text-left"
            >
              <ExternalLink className="h-4 w-4" /> Desktop-CTI (callto:)
            </button>
            <div className="px-2 pt-1 pb-0.5 text-[11px] text-muted-foreground">
              Tipp: Vor dem Start fragen wir kurz Anruftyp & Skript ab — passend zur Pipeline-Phase.
            </div>
          </PopoverContent>
        </Popover>
        {CentralToggle}
      </span>
      {orgId && (
        <CallSetupDialog
          open={setupOpen}
          onOpenChange={setSetupOpen}
          organizationId={orgId}
          caseId={caseId ?? null}
          contactId={contactId ?? null}
          phone={phone}
          onConfirm={finalizeCall}
        />
      )}
    </>
  );
}
