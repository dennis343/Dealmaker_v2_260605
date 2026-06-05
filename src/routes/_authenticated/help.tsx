import { createFileRoute } from "@tanstack/react-router";
import { HelpSection } from "@/components/sections/HelpSection";

export const Route = createFileRoute("/_authenticated/help")({ component: HelpPage });

function HelpPage() {
  return (
    <div className="p-6 lg:p-10 max-w-5xl">
      <HelpSection />
    </div>
  );
}
