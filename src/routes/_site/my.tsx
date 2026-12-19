import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";

/** Participant-only area. */
export const Route = createFileRoute("/_site/my")({
  beforeLoad: ({ context, location }) => {
    if (!context.viewer) {
      throw redirect({ to: "/sign-in", search: { redirect: location.href } });
    }
    if (context.viewer.role !== "participant") {
      throw redirect({ to: "/console" });
    }
    if (!context.viewer.hasProfile) {
      throw redirect({ to: "/profile", search: { redirect: location.href } });
    }
  },
  component: Outlet,
});
