import { createFileRoute } from "@tanstack/react-router";
import { db } from "@/db";
import { refValue } from "@/db/schema";
import type { ReportDimension } from "@/lib/report-dimensions";
import { REPORT_DIMENSIONS } from "@/lib/report-dimensions";
import { getSessionUser } from "@/server/core";
import { buildSalesReport } from "@/server/reports-core";

const DOMAIN: Record<ReportDimension, string | null> = {
  event: null,
  category: "EVENT_CATEGORY",
  city: "CITY",
  method: "PAYMENT_METHOD",
};
const QUOTE_RE = /"/gu;
const NEEDS_QUOTE_RE = /[",\n]/u;
const csvCell = (value: string | number) => {
  const text = String(value);
  return NEEDS_QUOTE_RE.test(text) ? `"${text.replace(QUOTE_RE, '""')}"` : text;
};

/** CSV export of the verified sales report: /api/reports/sales?dimension=city */
export const Route = createFileRoute("/api/reports/sales")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const user = await getSessionUser(request.headers);
        if (!(user && ["admin", "steward"].includes(user.role))) {
          return new Response("Staff sign-in required.", { status: 401 });
        }
        const url = new URL(request.url);
        const raw = url.searchParams.get("dimension") ?? "event";
        const dimension = (
          REPORT_DIMENSIONS.includes(raw as ReportDimension) ? raw : "event"
        ) as ReportDimension;
        const from = url.searchParams.get("from") ?? undefined;
        const to = url.searchParams.get("to") ?? undefined;
        const domain = DOMAIN[dimension];
        const labels = new Map(
          domain
            ? db
                .select()
                .from(refValue)
                .all()
                .filter((v) => v.domain === domain)
                .map((v) => [v.code, v.label])
            : []
        );
        const rows = buildSalesReport(dimension, from, to);
        const lines = [
          [
            dimension === "event" ? "event_id" : "code",
            "label",
            "tickets_sold",
            "revenue_idr",
          ].join(","),
          ...rows.map((r) =>
            [r.key, labels.get(r.key) ?? r.label, r.tickets, r.revenue]
              .map(csvCell)
              .join(",")
          ),
        ];
        return new Response(`${lines.join("\n")}\n`, {
          headers: {
            "content-type": "text/csv; charset=utf-8",
            "content-disposition": `attachment; filename="tiketku-sales-by-${dimension}.csv"`,
          },
        });
      },
    },
  },
});
