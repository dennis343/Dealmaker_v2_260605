import { createFileRoute, Link } from "@tanstack/react-router";
import { Check, Loader2 } from "lucide-react";

export const Route = createFileRoute("/checkout/return")({
  validateSearch: (search: Record<string, unknown>): { session_id?: string } => ({
    session_id: typeof search.session_id === "string" ? search.session_id : undefined,
  }),
  component: CheckoutReturn,
});

function CheckoutReturn() {
  const { session_id } = Route.useSearch();
  return (
    <div className="min-h-screen flex items-center justify-center px-4 bg-muted/30">
      <div className="max-w-md w-full bg-card border rounded-2xl p-8 text-center shadow-sm">
        {session_id ? (
          <>
            <div className="w-12 h-12 rounded-full bg-green-100 flex items-center justify-center mx-auto mb-4">
              <Check className="text-green-600" />
            </div>
            <h1 className="text-2xl font-semibold mb-2">Zahlung erfolgreich</h1>
            <p className="text-sm text-muted-foreground mb-6">
              Vielen Dank! Dein Tarif wird in wenigen Sekunden aktiviert.
            </p>
            <Link to="/admin/billing" className="inline-flex items-center justify-center w-full py-2.5 rounded-lg bg-primary text-primary-foreground text-sm font-medium">
              Zur Tarifverwaltung
            </Link>
          </>
        ) : (
          <>
            <Loader2 className="animate-spin mx-auto mb-4" />
            <p className="text-sm text-muted-foreground">Keine Session-Information gefunden.</p>
          </>
        )}
      </div>
    </div>
  );
}
