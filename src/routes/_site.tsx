import {
  createFileRoute,
  Link,
  Outlet,
  useRouteContext,
  useRouter,
} from "@tanstack/react-router";
import { LayoutDashboard, LogOut, Ticket, UserRound } from "lucide-react";
import { Logo, ThemeToggle } from "@/components/common";
import { buttonClass } from "@/components/ui";
import { authClient } from "@/lib/auth-client";

export const Route = createFileRoute("/_site")({
  component: SiteLayout,
});

const navLink =
  "inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-ink-soft text-sm hover:bg-surface-2 hover:text-ink";

function SiteLayout() {
  const { viewer } = useRouteContext({ from: "__root__" });
  const router = useRouter();
  const signOut = async () => {
    await authClient.signOut();
    await router.invalidate();
    await router.navigate({ to: "/" });
  };
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="border-line bg-paper/90 sticky top-0 z-20 border-b backdrop-blur">
        <nav
          aria-label="Main"
          className="mx-auto flex h-16 max-w-6xl items-center gap-2 px-4 sm:px-6"
        >
          <Logo className="mr-auto" />
          <Link
            activeOptions={{ exact: true }}
            activeProps={{ className: "text-ink font-medium" }}
            className={navLink}
            to="/"
          >
            Events
          </Link>
          {viewer?.role === "participant" ? (
            <>
              <Link
                activeProps={{ className: "text-ink font-medium" }}
                className={navLink}
                to="/my"
              >
                <Ticket aria-hidden className="size-4" />
                <span className="hidden sm:inline">My tickets</span>
              </Link>
              <Link
                activeProps={{ className: "text-ink font-medium" }}
                className={navLink}
                to="/profile"
              >
                <UserRound aria-hidden className="size-4" />
                <span className="hidden sm:inline">Profile</span>
              </Link>
            </>
          ) : null}
          {viewer && viewer.role !== "participant" ? (
            <Link className={navLink} to="/console">
              <LayoutDashboard aria-hidden className="size-4" />
              <span className="hidden sm:inline">Console</span>
            </Link>
          ) : null}
          <ThemeToggle />
          {viewer ? (
            <button
              aria-label="Sign out"
              className={navLink}
              onClick={signOut}
              type="button"
            >
              <LogOut aria-hidden className="size-4" />
              <span className="hidden md:inline">Sign out</span>
            </button>
          ) : (
            <Link className={buttonClass("primary", "sm")} to="/sign-in">
              Sign in
            </Link>
          )}
        </nav>
      </header>
      <main className="flex-1" id="content">
        <Outlet />
      </main>
      <footer className="border-line border-t">
        <div className="text-ink-soft mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-6 text-sm sm:px-6">
          <p>TiketKu runs locally. Payments here are simulated.</p>
          <p>Times are shown in WIB (UTC+7).</p>
        </div>
      </footer>
    </div>
  );
}
