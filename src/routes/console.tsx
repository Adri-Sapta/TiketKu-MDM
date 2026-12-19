import {
  createFileRoute,
  Link,
  Outlet,
  redirect,
  useRouter,
} from "@tanstack/react-router";
import type { LucideIcon } from "lucide-react";
import {
  BadgeCheck,
  Building2,
  CalendarRange,
  ChartColumn,
  ClipboardCheck,
  Database,
  Gauge,
  History,
  Landmark,
  LayoutDashboard,
  LogOut,
  ReceiptText,
  ScanLine,
  Users,
  UsersRound,
} from "lucide-react";
import { Logo, ThemeToggle } from "@/components/common";
import type { Role } from "@/lib/auth";
import { authClient } from "@/lib/auth-client";

export const Route = createFileRoute("/console")({
  beforeLoad: ({ context, location }) => {
    if (!context.viewer) {
      throw redirect({ to: "/sign-in", search: { redirect: location.href } });
    }
    if (context.viewer.role === "participant") {
      throw redirect({ to: "/my" });
    }
    return { staff: context.viewer };
  },
  head: () => ({ meta: [{ title: "Console | TiketKu" }] }),
  component: ConsoleLayout,
});

interface NavItem {
  icon: LucideIcon;
  label: string;
  roles?: Role[];
  to: string;
}

const NAV: { heading: string; items: NavItem[] }[] = [
  {
    heading: "Operations",
    items: [
      { to: "/console", label: "Overview", icon: LayoutDashboard },
      {
        to: "/console/payments",
        label: "Payments",
        icon: ReceiptText,
        roles: ["admin"],
      },
      {
        to: "/console/check-in",
        label: "Check-in",
        icon: ScanLine,
        roles: ["admin"],
      },
      { to: "/console/reports", label: "Sales reports", icon: ChartColumn },
    ],
  },
  {
    heading: "Master data",
    items: [
      {
        to: "/console/events",
        label: "Events and tickets",
        icon: CalendarRange,
      },
      { to: "/console/venues", label: "Venues", icon: Building2 },
      { to: "/console/organizers", label: "Organizers", icon: BadgeCheck },
      { to: "/console/bank-accounts", label: "Bank accounts", icon: Landmark },
      { to: "/console/participants", label: "Participants", icon: Users },
    ],
  },
  {
    heading: "Data governance",
    items: [
      { to: "/console/duplicates", label: "Duplicates", icon: UsersRound },
      { to: "/console/quality", label: "Data quality", icon: Gauge },
      { to: "/console/approvals", label: "Approvals", icon: ClipboardCheck },
      { to: "/console/reference", label: "Reference data", icon: Database },
      { to: "/console/audit", label: "Audit trail", icon: History },
    ],
  },
];

const ROLE_NAME: Record<string, string> = {
  admin: "Admin",
  steward: "Data steward",
};

function ConsoleLayout() {
  const { staff } = Route.useRouteContext();
  const router = useRouter();
  const signOut = async () => {
    await authClient.signOut();
    await router.invalidate();
    await router.navigate({ to: "/" });
  };
  return (
    <div className="flex min-h-dvh flex-col lg:flex-row">
      <aside className="border-line bg-surface border-b lg:sticky lg:top-0 lg:flex lg:h-dvh lg:w-64 lg:flex-col lg:border-r lg:border-b-0">
        <div className="flex h-16 items-center justify-between px-5">
          <Logo />
          <ThemeToggle />
        </div>
        <nav
          aria-label="Console"
          className="flex gap-6 overflow-x-auto px-3 pb-3 lg:flex-1 lg:flex-col lg:overflow-y-auto"
        >
          {NAV.map((section) => (
            <div
              className="flex shrink-0 flex-col gap-0.5"
              key={section.heading}
            >
              <p className="text-ink-soft px-3 pb-1 text-xs">
                {section.heading}
              </p>
              {section.items
                .filter(
                  (item) => !item.roles || item.roles.includes(staff.role)
                )
                .map((item) => (
                  <Link
                    activeOptions={{ exact: item.to === "/console" }}
                    activeProps={{
                      className: "bg-accent-soft font-medium text-accent",
                    }}
                    className="text-ink-soft hover:bg-surface-2 hover:text-ink flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm whitespace-nowrap"
                    key={item.to}
                    to={item.to}
                  >
                    <item.icon aria-hidden className="size-4" />
                    {item.label}
                  </Link>
                ))}
            </div>
          ))}
        </nav>
        <div className="border-line hidden border-t p-4 lg:block">
          <p className="text-sm font-medium">{staff.name}</p>
          <p className="text-ink-soft text-xs">
            {ROLE_NAME[staff.role] ?? staff.role}
          </p>
          <div className="mt-3 flex gap-2">
            <Link className="text-ink-soft hover:text-ink text-xs" to="/">
              Public site
            </Link>
            <button
              className="text-ink-soft hover:text-ink ml-auto inline-flex items-center gap-1 text-xs"
              onClick={signOut}
              type="button"
            >
              <LogOut aria-hidden className="size-3.5" />
              Sign out
            </button>
          </div>
        </div>
      </aside>
      <main className="min-w-0 flex-1 px-4 py-8 sm:px-8" id="content">
        <Outlet />
      </main>
    </div>
  );
}
