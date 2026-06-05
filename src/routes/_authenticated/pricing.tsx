import { createFileRoute } from "@tanstack/react-router";
import CAMPricingPage from "@/components/CAMPricingPage";

export const Route = createFileRoute("/_authenticated/pricing")({
  component: PricingPage,
  head: () => ({ meta: [{ title: "Tarife & Lizenzen" }] }),
});

function PricingPage() {
  return <CAMPricingPage />;
}
