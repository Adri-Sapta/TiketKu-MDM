import { eq } from "drizzle-orm";
import { db } from "@/db";
import { mEvent, mVenue, tPayment, tRegistration } from "@/db/schema";

export const REPORT_DIMENSIONS = [
  "event",
  "category",
  "city",
  "method",
] as const;
export type ReportDimension = (typeof REPORT_DIMENSIONS)[number];

/** Verified sales grouped by a dimension. Shared by the page and CSV export. */
export const buildSalesReport = (
  dimension: ReportDimension,
  from?: string,
  to?: string
) => {
  const rows = db
    .select({
      amount: tPayment.amount,
      methodCode: tPayment.methodCode,
      paidAt: tPayment.reviewedAt,
      eventId: mEvent.id,
      eventName: mEvent.name,
      categoryCode: mEvent.categoryCode,
      venueId: mEvent.venueId,
    })
    .from(tPayment)
    .innerJoin(tRegistration, eq(tRegistration.id, tPayment.registrationId))
    .innerJoin(mEvent, eq(mEvent.id, tRegistration.eventId))
    .where(eq(tPayment.statusCode, "VERIFIED"))
    .all();
  const venues = new Map(
    db
      .select()
      .from(mVenue)
      .where(eq(mVenue.isCurrent, true))
      .all()
      .map((v) => [v.venueId, v.cityCode])
  );
  const fromTs = from ? new Date(`${from}T00:00:00+07:00`) : null;
  const toTs = to ? new Date(`${to}T23:59:59+07:00`) : null;
  const groups = new Map<
    string,
    { key: string; label: string; tickets: number; revenue: number }
  >();
  for (const r of rows) {
    if (fromTs && r.paidAt && r.paidAt < fromTs) {
      continue;
    }
    if (toTs && r.paidAt && r.paidAt > toTs) {
      continue;
    }
    let key: string;
    let label: string;
    switch (dimension) {
      case "event":
        key = r.eventId;
        label = r.eventName;
        break;
      case "category":
        key = r.categoryCode;
        label = r.categoryCode;
        break;
      case "city":
        key = venues.get(r.venueId) ?? "UNKNOWN";
        label = key;
        break;
      default:
        key = r.methodCode;
        label = r.methodCode;
    }
    const g = groups.get(key) ?? { key, label, tickets: 0, revenue: 0 };
    g.tickets += 1;
    g.revenue += r.amount;
    groups.set(key, g);
  }
  return [...groups.values()].sort((a, b) => b.revenue - a.revenue);
};
