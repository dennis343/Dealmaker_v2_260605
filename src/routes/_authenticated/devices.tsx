import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/devices")({
  beforeLoad: ({ location }) => {
    if (location.pathname === "/devices") {
      throw redirect({ to: "/profile", search: { tab: "geraete" } });
    }
  },
  component: () => <Outlet />,
});
