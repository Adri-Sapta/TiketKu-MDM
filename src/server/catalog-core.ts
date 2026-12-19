import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { mVenue, tRegistration } from "@/db/schema";
import { QUOTA_HOLDING_STATUSES } from "@/lib/status";

/** Seats held per ticket type (business key), across all price versions. */
export const heldSeats = (ticketTypeIds: string[]) => {
  if (!ticketTypeIds.length) {
    return new Map<string, number>();
  }
  const rows = db
    .select({
      ticketTypeId: tRegistration.ticketTypeId,
      held: sql<number>`count(*)`,
    })
    .from(tRegistration)
    .where(
      and(
        inArray(tRegistration.ticketTypeId, ticketTypeIds),
        inArray(tRegistration.statusCode, [...QUOTA_HOLDING_STATUSES])
      )
    )
    .groupBy(tRegistration.ticketTypeId)
    .all();
  return new Map(rows.map((r) => [r.ticketTypeId, Number(r.held)]));
};

export const currentVenue = (venueId: string) =>
  db
    .select()
    .from(mVenue)
    .where(and(eq(mVenue.venueId, venueId), eq(mVenue.isCurrent, true)))
    .get();
