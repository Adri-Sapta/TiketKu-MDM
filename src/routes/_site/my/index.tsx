import { createFileRoute, Link } from "@tanstack/react-router";
import { DateBlock, Price } from "@/components/common";
import {
  buttonClass,
  EmptyState,
  PageHeader,
  StatusBadge,
} from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { useRefs } from "@/lib/refs";
import { listMyRegistrations } from "@/server/booking.fns";

export const Route = createFileRoute("/_site/my/")({
  loader: () => listMyRegistrations(),
  head: () => ({ meta: [{ title: "My tickets | TiketKu" }] }),
  component: MyTicketsPage,
});

const ACTIVE = ["DRAFT", "AWAITING_PAYMENT", "CONFIRMED"];

function MyTicketsPage() {
  const regs = Route.useLoaderData();
  const { label } = useRefs();
  const active = regs.filter((r) => ACTIVE.includes(r.statusCode));
  const past = regs.filter((r) => !ACTIVE.includes(r.statusCode));

  const list = (items: typeof regs) => (
    <ul className="flex flex-col gap-3">
      {items.map((r) => (
        <li key={r.code}>
          <Link
            className="border-line bg-surface hover:border-accent flex flex-wrap items-center gap-4 rounded-xl border p-4"
            data-testid="registration-row"
            params={{ code: r.code }}
            to="/my/$code"
          >
            <DateBlock date={r.startsAt} />
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{r.eventName}</p>
              <p className="text-ink-soft text-sm">
                {r.ticketName}, {r.venueName}
              </p>
              {r.statusCode === "AWAITING_PAYMENT" && r.expiresAt ? (
                <p className="text-warning mt-1 text-sm">
                  Pay before {formatDateTime(r.expiresAt)}
                </p>
              ) : null}
            </div>
            <div className="flex flex-col items-end gap-1.5">
              <StatusBadge
                code={r.statusCode}
                label={label("REGISTRATION_STATUS", r.statusCode)}
              />
              <span className="tabular text-ink-soft text-sm">{r.code}</span>
              <Price
                amount={r.amount}
                className="text-sm"
                currency={r.currencyCode}
              />
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <PageHeader
        actions={
          <Link className={buttonClass("secondary")} to="/">
            Find events
          </Link>
        }
        description="Orders waiting for payment, confirmed tickets and your history."
        title="My tickets"
      />
      {active.length ? (
        list(active)
      ) : (
        <EmptyState title="No upcoming tickets">
          Browse the events list and book a seat. It shows up here right away.
        </EmptyState>
      )}
      {past.length ? (
        <section className="mt-10">
          <h2 className="mb-3 text-lg font-semibold">History</h2>
          {list(past)}
        </section>
      ) : null}
    </div>
  );
}
