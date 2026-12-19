import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Download } from "lucide-react";
import type { FormEvent } from "react";
import { z } from "zod";
import {
  Bar,
  Button,
  buttonClass,
  EmptyState,
  Input,
  PageHeader,
  Panel,
  Stat,
  Table,
} from "@/components/ui";
import { cn, formatMoney } from "@/lib/format";
import { useRefs } from "@/lib/refs";
import { REPORT_DIMENSIONS } from "@/lib/report-dimensions";
import { getSalesReport } from "@/server/ops.fns";

const DIM_LABEL = {
  event: "Event",
  category: "Category",
  city: "City",
  method: "Payment method",
} as const;
const DIM_DOMAIN = {
  event: null,
  category: "EVENT_CATEGORY",
  city: "CITY",
  method: "PAYMENT_METHOD",
} as const;

export const Route = createFileRoute("/console/reports")({
  validateSearch: z.object({
    dimension: z.enum(REPORT_DIMENSIONS).optional(),
    from: z.string().optional(),
    to: z.string().optional(),
  }),
  loaderDeps: ({ search }) => search,
  loader: ({ deps }) =>
    getSalesReport({
      data: {
        dimension: deps.dimension ?? "event",
        from: deps.from,
        to: deps.to,
      },
    }),
  component: ReportsPage,
});

function ReportsPage() {
  const rows = Route.useLoaderData();
  const search = Route.useSearch();
  const dimension = search.dimension ?? "event";
  const navigate = useNavigate({ from: "/console/reports" });
  const { label } = useRefs();
  const domain = DIM_DOMAIN[dimension];
  const totalRevenue = rows.reduce((s, r) => s + r.revenue, 0);
  const totalTickets = rows.reduce((s, r) => s + r.tickets, 0);
  const max = Math.max(...rows.map((r) => r.revenue), 1);
  const csvParams = new URLSearchParams({
    dimension,
    ...(search.from ? { from: search.from } : {}),
    ...(search.to ? { to: search.to } : {}),
  });

  const onDates = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    navigate({
      search: (s) => ({
        ...s,
        from: (f.get("from") as string) || undefined,
        to: (f.get("to") as string) || undefined,
      }),
    });
  };

  return (
    <>
      <PageHeader
        actions={
          <a
            className={buttonClass("secondary")}
            href={`/api/reports/sales?${csvParams}`}
          >
            <Download aria-hidden className="size-4" />
            Export CSV
          </a>
        }
        description="Verified payments only. Categories, cities and methods come from reference data, so every report uses the same labels."
        title="Sales reports"
      />
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <nav aria-label="Group sales by" className="flex flex-wrap gap-1">
          {REPORT_DIMENSIONS.map((d) => (
            <Link
              className={cn(
                "rounded-lg px-3 py-1.5 text-sm",
                dimension === d
                  ? "bg-ink text-paper"
                  : "text-ink-soft hover:bg-surface-2"
              )}
              key={d}
              search={(s) => ({ ...s, dimension: d })}
              to="/console/reports"
            >
              By {DIM_LABEL[d].toLowerCase()}
            </Link>
          ))}
        </nav>
        <form
          className="flex flex-wrap items-center gap-2"
          key={JSON.stringify(search)}
          onSubmit={onDates}
        >
          <Input
            aria-label="Paid from"
            className="w-40"
            defaultValue={search.from}
            name="from"
            type="date"
          />
          <span className="text-ink-soft text-sm">to</span>
          <Input
            aria-label="Paid until"
            className="w-40"
            defaultValue={search.to}
            name="to"
            type="date"
          />
          <Button size="md" type="submit" variant="secondary">
            Apply
          </Button>
        </form>
      </div>
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Stat label="Revenue" value={formatMoney(totalRevenue)} />
        <Stat label="Tickets paid" value={totalTickets} />
        <Stat
          label="Average ticket"
          value={formatMoney(
            totalTickets ? Math.round(totalRevenue / totalTickets) : 0
          )}
        />
      </div>
      <Panel>
        {rows.length ? (
          <Table head={[DIM_LABEL[dimension], "Tickets", "Revenue", "Share"]}>
            {rows.map((r) => (
              <tr key={r.key}>
                <td className="font-medium">
                  {domain ? label(domain, r.key) : r.label}
                </td>
                <td className="tabular">{r.tickets}</td>
                <td className="tabular">{formatMoney(r.revenue)}</td>
                <td className="w-1/3">
                  <div className="flex items-center gap-3">
                    <Bar max={max} value={r.revenue} />
                    <span className="tabular text-ink-soft w-12 text-right text-xs">
                      {Math.round((r.revenue / (totalRevenue || 1)) * 100)}%
                    </span>
                  </div>
                </td>
              </tr>
            ))}
          </Table>
        ) : (
          <EmptyState title="No verified sales in this period" />
        )}
      </Panel>
    </>
  );
}
