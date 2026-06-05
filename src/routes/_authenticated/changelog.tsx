import { createFileRoute } from "@tanstack/react-router";
import { ChangelogSection } from "@/components/sections/ChangelogSection";

export const Route = createFileRoute("/_authenticated/changelog")({ component: ChangelogPage });

function ChangelogPage() {
  return (
    <div className="p-6 lg:p-8 max-w-4xl">
      <ChangelogSection />
    </div>
  );
}
