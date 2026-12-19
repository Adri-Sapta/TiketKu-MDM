import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useAction } from "@/components/common";
import { Button, Notice, PageHeader, Stat } from "@/components/ui";
import { formatMoney } from "@/lib/format";
import { getConsoleOverview, runExpirySweep } from "@/server/ops.fns";

export const Route = createFileRoute("/console/")({
  loader: () => getConsoleOverview(),
  component: OverviewPage,
});

function OverviewPage() {
  const o = Route.useLoaderData();
  const sweep = useAction(useServerFn(runExpirySweep));
  const isAdmin = o.user.role === "admin";
  const tasks = [
    isAdmin && o.pendingPayments
      ? {
          to: "/console/payments",
          text: `${o.pendingPayments} payments waiting for verification`,
        }
      : null,
    isAdmin && o.refundsDue
      ? {
          to: "/console/payments",
          text: `${o.refundsDue} cancelled tickets need a refund`,
        }
      : null,
    o.openDuplicates
      ? {
          to: "/console/duplicates",
          text: `${o.openDuplicates} possible duplicate participants`,
        }
      : null,
    o.openChanges
      ? {
          to: "/console/approvals",
          text: `${o.openChanges} master data changes waiting for approval`,
        }
      : null,
  ].filter((t): t is { to: string; text: string } => Boolean(t));

  return (
    <>
      <PageHeader
        actions={
          <Button
            onClick={() => sweep.run()}
            pending={sweep.pending}
            size="sm"
            variant="secondary"
          >
            Expire overdue orders now
          </Button>
        }
        description="Expired orders are released automatically every minute; the button runs the same job on demand."
        title={`Hello, ${o.user.name.split(" ")[0]}`}
      />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Verified revenue" value={formatMoney(o.revenue)} />
        <Stat label="Tickets sold" value={o.ticketsSold} />
        <Stat label="Payments to verify" value={o.pendingPayments} />
        <Stat label="Open duplicates" value={o.openDuplicates} />
      </div>
      <section className="mt-8 max-w-2xl">
        <h2 className="mb-3 text-lg font-semibold">Needs your attention</h2>
        {tasks.length ? (
          <ul className="flex flex-col gap-2">
            {tasks.map((t) => (
              <li key={t.text}>
                <Link
                  className="border-line bg-surface hover:border-accent flex items-center justify-between rounded-lg border px-4 py-3"
                  to={t.to}
                >
                  {t.text}
                  <span className="text-accent text-sm">Open</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <Notice tone="success">
            Nothing is waiting. Everything is up to date.
          </Notice>
        )}
      </section>
    </>
  );
}
