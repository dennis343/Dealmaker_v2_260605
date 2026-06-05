// Legacy route — Coaching-Report wurde in Call-Coach integriert.
// Wir leiten nur noch dorthin weiter, damit alte Links/Lesezeichen funktionieren.
import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/admin/coaching")({
  beforeLoad: () => {
    throw redirect({
      to: "/admin/call-intelligence",
      search: { tab: "coaching" },
    });
  },
});
