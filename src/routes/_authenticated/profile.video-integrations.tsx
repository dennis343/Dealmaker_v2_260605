import { createFileRoute } from "@tanstack/react-router";
import { VideoIntegrationsSection } from "@/components/sections/VideoIntegrationsSection";

export const Route = createFileRoute("/_authenticated/profile/video-integrations")({
  component: Page,
  head: () => ({ meta: [{ title: "Video-Dienste" }] }),
});

function Page() {
  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-4xl mx-auto">
      <VideoIntegrationsSection />
    </div>
  );
}
