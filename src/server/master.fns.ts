import { createServerFn } from "@tanstack/react-start";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import type { JsonObject } from "@/db/schema";
import {
  mBankAccount,
  mdmChangeRequest,
  mEvent,
  mOrganizer,
  mTicketType,
  mVenue,
  refValue,
} from "@/db/schema";
import {
  checkCapacity,
  isValidEmail,
  isValidPhone,
  isValidTaxId,
  normalizePhone,
} from "@/lib/dq";
import { newId } from "@/lib/ids";
import { heldSeats } from "./catalog-core";
import { requireUser, writeAudit } from "./core";

const STAFF = ["admin", "steward"] as const;
type Errors = Record<string, string>;
const DIGITS_RE = /^\d+$/u;
const NON_DIGIT_RE = /\D/gu;

const refExists = (
  domain: string,
  code: string | null | undefined,
  parent?: string | null
) => {
  if (!code) {
    return false;
  }
  const row = db
    .select()
    .from(refValue)
    .where(
      and(
        eq(refValue.domain, domain),
        eq(refValue.code, code),
        eq(refValue.isActive, true)
      )
    )
    .get();
  return Boolean(row && (parent === undefined || row.parentCode === parent));
};

const currentTickets = (eventId: string) =>
  db
    .select()
    .from(mTicketType)
    .where(
      and(eq(mTicketType.eventId, eventId), eq(mTicketType.isCurrent, true))
    )
    .all();

const venueRow = (venueId: string) =>
  db
    .select()
    .from(mVenue)
    .where(and(eq(mVenue.venueId, venueId), eq(mVenue.isCurrent, true)))
    .get();

/* ------------------------------------------------------------------ */
/* Events + ticket types                                               */
/* ------------------------------------------------------------------ */

export const listMasterEvents = createServerFn({ method: "GET" }).handler(
  async () => {
    await requireUser([...STAFF]);
    const events = db.select().from(mEvent).orderBy(asc(mEvent.startsAt)).all();
    const tickets = db
      .select()
      .from(mTicketType)
      .where(eq(mTicketType.isCurrent, true))
      .orderBy(asc(mTicketType.price))
      .all();
    const held = heldSeats(tickets.map((t) => t.ticketTypeId));
    const venues = db
      .select()
      .from(mVenue)
      .where(eq(mVenue.isCurrent, true))
      .all();
    const organizers = db
      .select()
      .from(mOrganizer)
      .orderBy(asc(mOrganizer.name))
      .all();
    return {
      events: events.map((e) => ({
        ...e,
        venue: venues.find((v) => v.venueId === e.venueId) ?? null,
        tickets: tickets
          .filter((t) => t.eventId === e.id)
          .map((t) => ({ ...t, held: held.get(t.ticketTypeId) ?? 0 })),
      })),
      venues,
      organizers,
    };
  }
);

const eventSchema = z.object({
  id: z.string().optional(),
  name: z.string(),
  description: z.string(),
  categoryCode: z.string(),
  subcategoryCode: z.string().optional(),
  venueId: z.string(),
  organizerId: z.string(),
  startsAt: z.string(),
  endsAt: z.string(),
  statusCode: z.string(),
});

/** Data quality rules for an event; returns field errors and parsed dates. */
const validateEvent = (data: z.infer<typeof eventSchema>) => {
  const errors: Errors = {};
  if (data.name.trim().length < 5) {
    errors.name = "Event name needs at least 5 characters.";
  }
  if (!refExists("EVENT_CATEGORY", data.categoryCode)) {
    errors.categoryCode = "Choose a category from the list.";
  }
  if (
    data.subcategoryCode &&
    !refExists("EVENT_SUBCATEGORY", data.subcategoryCode, data.categoryCode)
  ) {
    errors.subcategoryCode =
      "This subcategory does not belong to the category.";
  }
  if (!refExists("EVENT_STATUS", data.statusCode)) {
    errors.statusCode = "Choose a status from the list.";
  }
  const venue = venueRow(data.venueId);
  if (!venue) {
    errors.venueId = "Choose a venue.";
  }
  const organizer = db
    .select()
    .from(mOrganizer)
    .where(eq(mOrganizer.id, data.organizerId))
    .get();
  if (!organizer) {
    errors.organizerId = "Choose an organizer.";
  }
  const startsAt = new Date(`${data.startsAt}:00+07:00`);
  const endsAt = new Date(`${data.endsAt}:00+07:00`);
  if (Number.isNaN(startsAt.getTime())) {
    errors.startsAt = "Enter a start date and time.";
  }
  if (Number.isNaN(endsAt.getTime()) || endsAt <= startsAt) {
    errors.endsAt = "The end must be after the start.";
  }
  if (venue && data.id) {
    const total = currentTickets(data.id).reduce((s, t) => s + t.quota, 0);
    const capacityError = checkCapacity(venue.capacity, total);
    if (capacityError) {
      errors.venueId = capacityError;
    }
  }
  if (data.statusCode === "PUBLISHED" && organizer && !organizer.isVerified) {
    errors.statusCode = "Verify the organizer before publishing the event.";
  }
  return { errors, startsAt, endsAt };
};

export const saveEvent = createServerFn({ method: "POST" })
  .validator(eventSchema)
  .handler(async ({ data }) => {
    const user = await requireUser([...STAFF]);
    const { errors, startsAt, endsAt } = validateEvent(data);
    if (Object.keys(errors).length) {
      return { ok: false as const, errors };
    }
    const values = {
      name: data.name.trim(),
      description: data.description.trim(),
      categoryCode: data.categoryCode,
      subcategoryCode: data.subcategoryCode || null,
      venueId: data.venueId,
      organizerId: data.organizerId,
      startsAt,
      endsAt,
      statusCode: data.statusCode,
    };
    const actor = { id: user.id, name: user.name };
    if (data.id) {
      const before = db
        .select()
        .from(mEvent)
        .where(eq(mEvent.id, data.id))
        .get();
      if (!before) {
        throw new Error("Event not found.");
      }
      db.update(mEvent)
        .set({ ...values, version: before.version + 1, updatedAt: new Date() })
        .where(eq(mEvent.id, data.id))
        .run();
      const changed = Object.fromEntries(
        Object.entries(values).filter(
          ([k, v]) => String(before[k as keyof typeof before]) !== String(v)
        )
      );
      writeAudit(db, {
        entityType: "event",
        entityId: data.id,
        action: "UPDATE",
        actor,
        oldValue: Object.fromEntries(
          Object.keys(changed).map((k) => [k, before[k as keyof typeof before]])
        ),
        newValue: { ...changed, version: before.version + 1 },
      });
      return { ok: true as const, id: data.id };
    }
    const id = `evt-${newId().slice(0, 8)}`;
    db.insert(mEvent)
      .values({ id, ...values })
      .run();
    writeAudit(db, {
      entityType: "event",
      entityId: id,
      action: "CREATE",
      actor,
      newValue: values,
    });
    return { ok: true as const, id };
  });

const ticketSchema = z.object({
  eventId: z.string(),
  ticketTypeId: z.string().optional(),
  classCode: z.string(),
  name: z.string(),
  price: z.coerce.number(),
  quota: z.coerce.number(),
});

/** Ticket type changes are SCD Type 2: close the current row, open a new one. */
export const saveTicketType = createServerFn({ method: "POST" })
  .validator(ticketSchema)
  .handler(async ({ data }) => {
    const user = await requireUser([...STAFF]);
    const errors: Errors = {};
    if (!refExists("TICKET_CLASS", data.classCode)) {
      errors.classCode = "Choose a ticket class.";
    }
    if (data.name.trim().length < 2) {
      errors.name = "Name the ticket type.";
    }
    if (!Number.isInteger(data.price) || data.price < 0) {
      errors.price = "Price must be a whole number of 0 or more.";
    }
    if (!Number.isInteger(data.quota) || data.quota < 1) {
      errors.quota = "Quota must be at least 1.";
    }
    const event = db
      .select()
      .from(mEvent)
      .where(eq(mEvent.id, data.eventId))
      .get();
    if (!event) {
      throw new Error("Event not found.");
    }
    const others = currentTickets(event.id).filter(
      (t) => t.ticketTypeId !== data.ticketTypeId
    );
    const venue = venueRow(event.venueId);
    const capacityError = venue
      ? checkCapacity(
          venue.capacity,
          others.reduce((s, t) => s + t.quota, 0) + data.quota
        )
      : null;
    if (capacityError) {
      errors.quota = capacityError;
    }
    if (data.ticketTypeId) {
      const held = heldSeats([data.ticketTypeId]).get(data.ticketTypeId) ?? 0;
      if (data.quota < held) {
        errors.quota = `${held} seats are already sold or reserved; quota cannot go below that.`;
      }
    }
    if (Object.keys(errors).length) {
      return { ok: false as const, errors };
    }
    const now = new Date();
    const actor = { id: user.id, name: user.name };
    const values = {
      classCode: data.classCode,
      name: data.name.trim(),
      price: data.price,
      quota: data.quota,
    };
    if (data.ticketTypeId) {
      const current = db
        .select()
        .from(mTicketType)
        .where(
          and(
            eq(mTicketType.ticketTypeId, data.ticketTypeId),
            eq(mTicketType.isCurrent, true)
          )
        )
        .get();
      if (!current) {
        throw new Error("Ticket type not found.");
      }
      const unchanged =
        current.classCode === values.classCode &&
        current.name === values.name &&
        current.price === values.price &&
        current.quota === values.quota;
      if (unchanged) {
        return { ok: true as const };
      }
      db.transaction((tx) => {
        tx.update(mTicketType)
          .set({ validTo: now, isCurrent: false })
          .where(eq(mTicketType.ticketTypeKey, current.ticketTypeKey))
          .run();
        tx.insert(mTicketType)
          .values({
            ticketTypeId: current.ticketTypeId,
            eventId: current.eventId,
            ...values,
            validFrom: now,
            changedBy: user.name,
          })
          .run();
        writeAudit(tx, {
          entityType: "ticket_type",
          entityId: current.ticketTypeId,
          action: "UPDATE",
          actor,
          oldValue: {
            price: current.price,
            quota: current.quota,
            name: current.name,
          },
          newValue: {
            price: values.price,
            quota: values.quota,
            name: values.name,
          },
        });
      });
      return { ok: true as const };
    }
    const ticketTypeId = `tt-${newId().slice(0, 8)}`;
    db.insert(mTicketType)
      .values({
        ticketTypeId,
        eventId: event.id,
        ...values,
        validFrom: now,
        changedBy: user.name,
      })
      .run();
    writeAudit(db, {
      entityType: "ticket_type",
      entityId: ticketTypeId,
      action: "CREATE",
      actor,
      newValue: values,
    });
    return { ok: true as const };
  });

export const getHistory = createServerFn({ method: "GET" })
  .validator(
    z.object({ kind: z.enum(["ticket_type", "venue"]), id: z.string() })
  )
  .handler(async ({ data }) => {
    await requireUser([...STAFF]);
    if (data.kind === "ticket_type") {
      return db
        .select()
        .from(mTicketType)
        .where(eq(mTicketType.ticketTypeId, data.id))
        .orderBy(desc(mTicketType.validFrom))
        .all()
        .map((t) => ({
          key: t.ticketTypeKey,
          validFrom: t.validFrom,
          validTo: t.validTo,
          isCurrent: t.isCurrent,
          changedBy: t.changedBy,
          values: { Name: t.name, Price: t.price, Quota: t.quota },
        }));
    }
    return db
      .select()
      .from(mVenue)
      .where(eq(mVenue.venueId, data.id))
      .orderBy(desc(mVenue.validFrom))
      .all()
      .map((v) => ({
        key: v.venueKey,
        validFrom: v.validFrom,
        validTo: v.validTo,
        isCurrent: v.isCurrent,
        changedBy: v.changedBy,
        values: {
          Name: v.name,
          Address: v.address,
          Capacity: v.capacity,
          City: v.cityCode,
        },
      }));
  });

/* ------------------------------------------------------------------ */
/* Venues (SCD Type 2)                                                 */
/* ------------------------------------------------------------------ */

export const listVenues = createServerFn({ method: "GET" }).handler(
  async () => {
    await requireUser([...STAFF]);
    const venues = db
      .select()
      .from(mVenue)
      .where(eq(mVenue.isCurrent, true))
      .orderBy(asc(mVenue.name))
      .all();
    const versions = db.select({ venueId: mVenue.venueId }).from(mVenue).all();
    return venues.map((v) => ({
      ...v,
      versions: versions.filter((x) => x.venueId === v.venueId).length,
    }));
  }
);

export const saveVenue = createServerFn({ method: "POST" })
  .validator(
    z.object({
      venueId: z.string().optional(),
      name: z.string(),
      address: z.string(),
      cityCode: z.string(),
      capacity: z.coerce.number(),
    })
  )
  .handler(async ({ data }) => {
    const user = await requireUser([...STAFF]);
    const errors: Errors = {};
    if (data.name.trim().length < 3) {
      errors.name = "Venue name needs at least 3 characters.";
    }
    if (data.address.trim().length < 8) {
      errors.address = "Enter the full street address.";
    }
    if (!refExists("CITY", data.cityCode)) {
      errors.cityCode = "Choose a city from the list.";
    }
    if (!Number.isInteger(data.capacity) || data.capacity < 1) {
      errors.capacity = "Capacity must be at least 1.";
    }
    if (data.venueId && !errors.capacity) {
      const events = db
        .select()
        .from(mEvent)
        .where(eq(mEvent.venueId, data.venueId))
        .all();
      for (const e of events) {
        const total = currentTickets(e.id).reduce((s, t) => s + t.quota, 0);
        const capacityError = checkCapacity(data.capacity, total);
        if (capacityError) {
          errors.capacity = `${e.name}: ${capacityError}`;
          break;
        }
      }
    }
    if (Object.keys(errors).length) {
      return { ok: false as const, errors };
    }
    const now = new Date();
    const actor = { id: user.id, name: user.name };
    const values = {
      name: data.name.trim(),
      address: data.address.trim(),
      cityCode: data.cityCode,
      capacity: data.capacity,
    };
    if (data.venueId) {
      const current = venueRow(data.venueId);
      if (!current) {
        throw new Error("Venue not found.");
      }
      db.transaction((tx) => {
        tx.update(mVenue)
          .set({ validTo: now, isCurrent: false })
          .where(eq(mVenue.venueKey, current.venueKey))
          .run();
        tx.insert(mVenue)
          .values({
            venueId: current.venueId,
            ...values,
            validFrom: now,
            changedBy: user.name,
          })
          .run();
        writeAudit(tx, {
          entityType: "venue",
          entityId: current.venueId,
          action: "UPDATE",
          actor,
          oldValue: {
            name: current.name,
            address: current.address,
            cityCode: current.cityCode,
            capacity: current.capacity,
          },
          newValue: values,
        });
      });
      return { ok: true as const };
    }
    const venueId = `ven-${newId().slice(0, 8)}`;
    db.insert(mVenue)
      .values({ venueId, ...values, validFrom: now, changedBy: user.name })
      .run();
    writeAudit(db, {
      entityType: "venue",
      entityId: venueId,
      action: "CREATE",
      actor,
      newValue: values,
    });
    return { ok: true as const };
  });

/* ------------------------------------------------------------------ */
/* Organizers                                                          */
/* ------------------------------------------------------------------ */

export const listOrganizers = createServerFn({ method: "GET" }).handler(
  async () => {
    await requireUser([...STAFF]);
    return db.select().from(mOrganizer).orderBy(asc(mOrganizer.name)).all();
  }
);

export const saveOrganizer = createServerFn({ method: "POST" })
  .validator(
    z.object({
      id: z.string().optional(),
      name: z.string(),
      taxId: z.string(),
      email: z.string(),
      phone: z.string(),
      cityCode: z.string(),
    })
  )
  .handler(async ({ data }) => {
    const user = await requireUser([...STAFF]);
    const errors: Errors = {};
    const taxId = data.taxId.replace(NON_DIGIT_RE, "");
    const phone = normalizePhone(data.phone);
    if (data.name.trim().length < 3) {
      errors.name = "Organizer name needs at least 3 characters.";
    }
    if (!isValidTaxId(taxId)) {
      errors.taxId = "NPWP must be 15 or 16 digits.";
    }
    if (!isValidEmail(data.email)) {
      errors.email = "Email format is invalid.";
    }
    if (!isValidPhone(phone)) {
      errors.phone = "Phone must be an Indonesian mobile number (+628…).";
    }
    if (!refExists("CITY", data.cityCode)) {
      errors.cityCode = "Choose a city from the list.";
    }
    if (Object.keys(errors).length) {
      return { ok: false as const, errors };
    }
    const values = {
      name: data.name.trim(),
      taxId,
      email: data.email.trim().toLowerCase(),
      phone,
      cityCode: data.cityCode,
    };
    const actor = { id: user.id, name: user.name };
    if (data.id) {
      const before = db
        .select()
        .from(mOrganizer)
        .where(eq(mOrganizer.id, data.id))
        .get();
      if (!before) {
        throw new Error("Organizer not found.");
      }
      // Changing the tax ID invalidates the earlier identity verification.
      const reverify = before.taxId !== taxId;
      db.update(mOrganizer)
        .set({
          ...values,
          isVerified: reverify ? false : before.isVerified,
          updatedAt: new Date(),
        })
        .where(eq(mOrganizer.id, data.id))
        .run();
      writeAudit(db, {
        entityType: "organizer",
        entityId: data.id,
        action: "UPDATE",
        actor,
        oldValue: {
          name: before.name,
          taxId: before.taxId,
          email: before.email,
          phone: before.phone,
        },
        newValue: { ...values, ...(reverify ? { isVerified: false } : {}) },
      });
      return { ok: true as const };
    }
    const id = `org-${newId().slice(0, 8)}`;
    db.insert(mOrganizer)
      .values({ id, ...values })
      .run();
    writeAudit(db, {
      entityType: "organizer",
      entityId: id,
      action: "CREATE",
      actor,
      newValue: values,
    });
    return { ok: true as const };
  });

export const verifyOrganizer = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.string() }))
  .handler(async ({ data }) => {
    const user = await requireUser(["steward"]);
    const org = db
      .select()
      .from(mOrganizer)
      .where(eq(mOrganizer.id, data.id))
      .get();
    if (!org) {
      throw new Error("Organizer not found.");
    }
    if (!(org.taxId && isValidTaxId(org.taxId))) {
      throw new Error("Fix the NPWP before verifying this organizer.");
    }
    db.update(mOrganizer)
      .set({ isVerified: true, updatedAt: new Date() })
      .where(eq(mOrganizer.id, data.id))
      .run();
    writeAudit(db, {
      entityType: "organizer",
      entityId: data.id,
      action: "VERIFY",
      actor: { id: user.id, name: user.name },
      oldValue: { isVerified: false },
      newValue: { isVerified: true },
    });
    return { ok: true };
  });

/* ------------------------------------------------------------------ */
/* Bank accounts: stewardship workflow (four-eyes)                     */
/* ------------------------------------------------------------------ */

export const listBankAccounts = createServerFn({ method: "GET" }).handler(
  async () => {
    await requireUser([...STAFF]);
    return {
      accounts: db
        .select()
        .from(mBankAccount)
        .orderBy(asc(mBankAccount.createdAt))
        .all(),
      requests: db
        .select()
        .from(mdmChangeRequest)
        .where(eq(mdmChangeRequest.entityType, "bank_account"))
        .orderBy(desc(mdmChangeRequest.createdAt))
        .all(),
    };
  }
);

export const submitBankChange = createServerFn({ method: "POST" })
  .validator(
    z.object({
      accountId: z.string().optional(),
      action: z.enum(["CREATE", "UPDATE", "DEACTIVATE"]),
      bankCode: z.string(),
      accountNumber: z.string(),
      accountHolder: z.string(),
      reason: z.string(),
    })
  )
  .handler(async ({ data }) => {
    const user = await requireUser([...STAFF]);
    const errors: Errors = {};
    const accountNumber = data.accountNumber.replace(NON_DIGIT_RE, "");
    if (data.action !== "DEACTIVATE") {
      if (!refExists("BANK", data.bankCode)) {
        errors.bankCode = "Choose a bank from the list.";
      }
      if (
        !(
          DIGITS_RE.test(accountNumber) &&
          accountNumber.length >= 10 &&
          accountNumber.length <= 16
        )
      ) {
        errors.accountNumber = "Account number must be 10 to 16 digits.";
      }
      if (data.accountHolder.trim().length < 3) {
        errors.accountHolder = "Enter the account holder name.";
      }
    }
    if (data.reason.trim().length < 10) {
      errors.reason =
        "Explain the change in at least 10 characters for the reviewer.";
    }
    const existing = data.accountId
      ? db
          .select()
          .from(mBankAccount)
          .where(eq(mBankAccount.id, data.accountId))
          .get()
      : null;
    if (data.action !== "CREATE" && !existing) {
      throw new Error("Account not found.");
    }
    const open = db
      .select()
      .from(mdmChangeRequest)
      .where(
        and(
          eq(mdmChangeRequest.status, "SUBMITTED"),
          eq(mdmChangeRequest.entityType, "bank_account"),
          data.accountId
            ? eq(mdmChangeRequest.entityId, data.accountId)
            : undefined
        )
      )
      .get();
    if (open && data.accountId) {
      errors.reason = "This account already has a change waiting for review.";
    }
    if (Object.keys(errors).length) {
      return { ok: false as const, errors };
    }
    const payload: JsonObject =
      data.action === "DEACTIVATE"
        ? { isActive: false }
        : {
            bankCode: data.bankCode,
            accountNumber,
            accountHolder: data.accountHolder.trim(),
          };
    const id = newId();
    db.insert(mdmChangeRequest)
      .values({
        id,
        entityType: "bank_account",
        entityId: existing?.id ?? null,
        action: data.action,
        payload,
        previous: existing
          ? {
              bankCode: existing.bankCode,
              accountNumber: existing.accountNumber,
              accountHolder: existing.accountHolder,
              isActive: existing.isActive,
            }
          : null,
        reason: data.reason.trim(),
        requestedBy: user.name,
      })
      .run();
    writeAudit(db, {
      entityType: "change_request",
      entityId: id,
      action: "SUBMIT",
      actor: { id: user.id, name: user.name },
      newValue: { action: data.action, payload },
    });
    return { ok: true as const };
  });

export const listChangeRequests = createServerFn({ method: "GET" }).handler(
  async () => {
    await requireUser([...STAFF]);
    return db
      .select()
      .from(mdmChangeRequest)
      .orderBy(desc(mdmChangeRequest.createdAt))
      .all();
  }
);

export const reviewChangeRequest = createServerFn({ method: "POST" })
  .validator(
    z.object({
      id: z.string(),
      decision: z.enum(["APPROVED", "REJECTED"]),
      note: z.string().optional(),
    })
  )
  .handler(async ({ data }) => {
    const user = await requireUser(["steward"]);
    const request = db
      .select()
      .from(mdmChangeRequest)
      .where(eq(mdmChangeRequest.id, data.id))
      .get();
    if (request?.status !== "SUBMITTED") {
      throw new Error("This request is no longer waiting for review.");
    }
    if (request.requestedBy === user.name) {
      throw new Error("You cannot review a change you submitted yourself.");
    }
    if (
      data.decision === "REJECTED" &&
      !(data.note && data.note.trim().length >= 5)
    ) {
      throw new Error("Tell the requester why the change was rejected.");
    }
    const now = new Date();
    const actor = { id: user.id, name: user.name };
    db.transaction((tx) => {
      tx.update(mdmChangeRequest)
        .set({
          status: data.decision,
          reviewedBy: user.name,
          reviewedAt: now,
          reviewNote: data.note?.trim() || null,
          updatedAt: now,
        })
        .where(eq(mdmChangeRequest.id, request.id))
        .run();
      if (
        data.decision === "APPROVED" &&
        request.entityType === "bank_account"
      ) {
        const p = request.payload as {
          bankCode?: string;
          accountNumber?: string;
          accountHolder?: string;
          isActive?: boolean;
        };
        if (request.action === "CREATE") {
          const accountId = `acc-${newId().slice(0, 8)}`;
          tx.insert(mBankAccount)
            .values({
              id: accountId,
              bankCode: p.bankCode ?? "",
              accountNumber: p.accountNumber ?? "",
              accountHolder: p.accountHolder ?? "",
              approvedBy: user.name,
              approvedAt: now,
            })
            .run();
          writeAudit(tx, {
            entityType: "bank_account",
            entityId: accountId,
            action: "CREATE",
            actor,
            newValue: p,
          });
        } else if (request.entityId) {
          tx.update(mBankAccount)
            .set({
              ...p,
              approvedBy: user.name,
              approvedAt: now,
              updatedAt: now,
            })
            .where(eq(mBankAccount.id, request.entityId))
            .run();
          writeAudit(tx, {
            entityType: "bank_account",
            entityId: request.entityId,
            action: request.action,
            actor,
            oldValue: request.previous,
            newValue: p,
          });
        }
      }
      writeAudit(tx, {
        entityType: "change_request",
        entityId: request.id,
        action: data.decision === "APPROVED" ? "APPROVE" : "REJECT",
        actor,
        oldValue: { status: "SUBMITTED" },
        newValue: { status: data.decision, note: data.note },
      });
    });
    return { ok: true };
  });

/** Used by dropdowns that need entity choices (not reference data). */
export const listEventChoices = createServerFn({ method: "GET" }).handler(
  async () => {
    await requireUser([...STAFF]);
    return db
      .select({ id: mEvent.id, name: mEvent.name })
      .from(mEvent)
      .where(inArray(mEvent.statusCode, ["PUBLISHED", "CLOSED", "COMPLETED"]))
      .all();
  }
);
