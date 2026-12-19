import { notFound } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { and, asc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { mEvent, mOrganizer, mTicketType, mVenue } from "@/db/schema";
import { currentVenue, heldSeats } from "./catalog-core";
import { expireOverdue } from "./core";

const filtersSchema = z.object({
  q: z.string().optional(),
  category: z.string().optional(),
  city: z.string().optional(),
  from: z.string().optional(),
  to: z.string().optional(),
});

export type CatalogFilters = z.infer<typeof filtersSchema>;

export const listEvents = createServerFn({ method: "GET" })
  .validator(filtersSchema)
  .handler(({ data }) => {
    expireOverdue();
    const events = db
      .select({
        event: mEvent,
        venue: mVenue,
        organizerName: mOrganizer.name,
      })
      .from(mEvent)
      .innerJoin(
        mVenue,
        and(eq(mVenue.venueId, mEvent.venueId), eq(mVenue.isCurrent, true))
      )
      .innerJoin(mOrganizer, eq(mOrganizer.id, mEvent.organizerId))
      .where(inArray(mEvent.statusCode, ["PUBLISHED", "CLOSED"]))
      .orderBy(asc(mEvent.startsAt))
      .all();

    const fromTs = data.from ? new Date(`${data.from}T00:00:00+07:00`) : null;
    const toTs = data.to ? new Date(`${data.to}T23:59:59+07:00`) : null;
    const q = data.q?.trim().toLowerCase();

    const filtered = events.filter(({ event, venue }) => {
      if (data.category && event.categoryCode !== data.category) {
        return false;
      }
      if (data.city && venue.cityCode !== data.city) {
        return false;
      }
      if (fromTs && event.startsAt < fromTs) {
        return false;
      }
      if (toTs && event.startsAt > toTs) {
        return false;
      }
      if (q && !`${event.name} ${venue.name}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });

    const tickets = filtered.length
      ? db
          .select()
          .from(mTicketType)
          .where(
            and(
              inArray(
                mTicketType.eventId,
                filtered.map((f) => f.event.id)
              ),
              eq(mTicketType.isCurrent, true)
            )
          )
          .all()
      : [];
    const held = heldSeats(tickets.map((t) => t.ticketTypeId));

    return filtered.map(({ event, venue, organizerName }) => {
      const own = tickets.filter((t) => t.eventId === event.id);
      const remaining = own.reduce(
        (sum, t) =>
          sum + Math.max(0, t.quota - (held.get(t.ticketTypeId) ?? 0)),
        0
      );
      return {
        ...event,
        venueName: venue.name,
        cityCode: venue.cityCode,
        organizerName,
        fromPrice: own.length ? Math.min(...own.map((t) => t.price)) : 0,
        remaining,
        totalQuota: own.reduce((s, t) => s + t.quota, 0),
      };
    });
  });

export type CatalogEvent = Awaited<ReturnType<typeof listEvents>>[number];

export const getEvent = createServerFn({ method: "GET" })
  .validator(z.object({ id: z.string() }))
  .handler(({ data }) => {
    expireOverdue();
    const event = db.select().from(mEvent).where(eq(mEvent.id, data.id)).get();
    if (!event || event.statusCode === "DRAFT") {
      throw notFound();
    }
    const venue = currentVenue(event.venueId);
    const organizer = db
      .select()
      .from(mOrganizer)
      .where(eq(mOrganizer.id, event.organizerId))
      .get();
    const tickets = db
      .select()
      .from(mTicketType)
      .where(
        and(eq(mTicketType.eventId, event.id), eq(mTicketType.isCurrent, true))
      )
      .orderBy(asc(mTicketType.price))
      .all();
    const held = heldSeats(tickets.map((t) => t.ticketTypeId));
    return {
      event,
      venue,
      organizer,
      tickets: tickets.map((t) => ({
        ...t,
        remaining: Math.max(0, t.quota - (held.get(t.ticketTypeId) ?? 0)),
      })),
    };
  });
