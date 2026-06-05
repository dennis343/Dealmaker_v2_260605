import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Calendar, CheckCircle2, AlertCircle } from "lucide-react";
import { getMyGoogleCalendarStatus } from "@/lib/google-oauth.functions";

export function MyGoogleCalendarCard() {
  const fn = useServerFn(getMyGoogleCalendarStatus);
  const { data } = useQuery({
    queryKey: ["my-google-calendar-status"],
    queryFn: () => fn({ data: {} as never }),
  });
  const i = data?.integration ?? null;
  const connected = !!i?.is_connected;

  return (
    <Card className="p-6">
      <div className="flex items-start gap-3">
        <Calendar className="h-5 w-5 mt-0.5 text-muted-foreground" />
        <div className="flex-1 space-y-2">
          <div className="flex items-center gap-2">
            <h3 className="font-semibold">Google Kalender</h3>
            {connected ? (
              <Badge variant="default" className="gap-1">
                <CheckCircle2 className="h-3 w-3" /> Verbunden
              </Badge>
            ) : (
              <Badge variant="outline" className="gap-1">
                <AlertCircle className="h-3 w-3" /> Nicht verbunden
              </Badge>
            )}
          </div>
          <p className="text-sm text-muted-foreground">
            Wird automatisch beim Verbinden von Google E-Mail mit aktiviert (gleicher OAuth-Client deckt
            Gmail + Kalender ab).
          </p>
          {connected && (
            <div className="text-sm text-muted-foreground">
              Konto: <span className="font-medium text-foreground">{i?.account_email ?? "—"}</span>
              {i?.last_sync_at && (
                <span className="ml-3">
                  Letzte Synchronisation: {new Date(i.last_sync_at).toLocaleString("de-DE")}
                </span>
              )}
            </div>
          )}
          {i?.last_error && (
            <div className="text-sm text-destructive">Fehler: {i.last_error}</div>
          )}
        </div>
      </div>
    </Card>
  );
}
