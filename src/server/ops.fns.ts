import { createServerFn } from "@tanstack/react-start";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  mBankAccount,
  mdmChangeRequest,
  mdmMatchCandidate,
  mEvent,
  mParticipant,
  mTicketType,
  tCheckin,
  tPayment,
  tRegistration,
} from "@/db/schema";
import { REPORT_DIMENSIONS } from "@/lib/report-dimensions";
import { assertTransition } from "@/lib/status";
import { expireOverdue, requireUser, resolveGolden, writeAudit } from "./core";
import { applyPaymentDecision } from "./ops-core";
import { buildSalesReport } from "./reports-core";

const STAFF = ["admin", "steward"] as const;

/* ------------------------------------------------------------------ */
/* Dashboard                                                           */
/* ------------------------------------------------------------------ */

export const getConsoleOverview = createServerFn({ method: "GET" }).handler(
  async () => {
    const user = await requireUser([...STAFF]);
    expireOverdue();
    const count = (q: { c: number } | undefined) => Number(q?.c ?? 0);
    const pendingPayments = count(
      db
        .select({ c: sql<number>`count(*)` })
        .from(tPayment)
        .where(eq(tPayment.statusCode, "PENDING"))
        .get()
    );
    const revenue = Number(
      db
        .select({ s: sql<number>`coalesce(sum(${tPayment.amount}), 0)` })
        .from(tPayment)
        .where(eq(tPayment.statusCode, "VERIFIED"))
        .get()?.s ?? 0
    );
    const ticketsSold = count(
      db
        .select({ c: sql<number>`count(*)` })
        .from(tRegistration)
        .where(inArray(tRegistration.statusCode, ["CONFIRMED", "ATTENDED"]))
        .get()
    );
    const openDuplicates = count(
      db
        .select({ c: sql<number>`count(*)` })
        .from(mdmMatchCandidate)
        .where(eq(mdmMatchCandidate.status, "OPEN"))
        .get()
    );
    const openChanges = count(
      db
        .select({ c: sql<number>`count(*)` })
        .from(mdmChangeRequest)
        .where(eq(mdmChangeRequest.status, "SUBMITTED"))
        .get()
    );
    const refundsDue = count(
      db
        .select({ c: sql<number>`count(*)` })
        .from(tRegistration)
        .innerJoin(tPayment, eq(tPayment.registrationId, tRegistration.id))
        .where(
          and(
            eq(tRegistration.statusCode, "CANCELLED"),
            eq(tPayment.statusCode, "VERIFIED")
          )
        )
        .get()
    );
    return {
      user,
      pendingPayments,
      revenue,
      ticketsSold,
      openDuplicates,
      openChanges,
      refundsDue,
    };
  }
);

/* ------------------------------------------------------------------ */
/* Payment verification                                                */
/* ------------------------------------------------------------------ */

export const listPayments = createServerFn({ method: "GET" })
  .validator(z.object({ status: z.string().default("PENDING") }))
  .handler(async ({ data }) => {
    await requireUser(["admin"]);
    expireOverdue();
    const rows = db
      .select({
        payment: tPayment,
        reg: tRegistration,
        eventName: mEvent.name,
        currencyCode: mEvent.currencyCode,
        participantId: mParticipant.id,
        fullName: mParticipant.fullName,
        email: mParticipant.email,
      })
      .from(tPayment)
      .innerJoin(tRegistration, eq(tRegistration.id, tPayment.registrationId))
      .innerJoin(mEvent, eq(mEvent.id, tRegistration.eventId))
      .innerJoin(mParticipant, eq(mParticipant.id, tRegistration.participantId))
      .where(
        data.status === "ALL" ? undefined : eq(tPayment.statusCode, data.status)
      )
      .orderBy(desc(tPayment.createdAt))
      .all();
    const accounts = new Map(
      db
        .select()
        .from(mBankAccount)
        .all()
        .map((a) => [a.id, a])
    );
    return rows.map((r) => {
      const golden = resolveGolden(r.participantId);
      const account = r.payment.bankAccountId
        ? accounts.get(r.payment.bankAccountId)
        : undefined;
      return {
        id: r.payment.id,
        methodCode: r.payment.methodCode,
        amount: r.payment.amount,
        expectedAmount: r.reg.amount,
        statusCode: r.payment.statusCode,
        payerName: r.payment.payerName,
        proofFile: r.payment.proofFile,
        externalRef: r.payment.externalRef,
        externalStatus: r.payment.externalStatus,
        rejectionReasonCode: r.payment.rejectionReasonCode,
        reviewedBy: r.payment.reviewedBy,
        createdAt: r.payment.createdAt,
        account: account
          ? `${account.bankCode}|${account.accountNumber}`
          : null,
        registrationCode: r.reg.code,
        registrationStatus: r.reg.statusCode,
        expiresAt: r.reg.expiresAt,
        eventName: r.eventName,
        currencyCode: r.currencyCode,
        participantName: golden?.fullName ?? r.fullName,
        participantEmail: golden?.email ?? r.email,
      };
    });
  });

export const reviewPayment = createServerFn({ method: "POST" })
  .validator(
    z.object({
      paymentId: z.string(),
      decision: z.enum(["VERIFIED", "REJECTED"]),
      reasonCode: z.string().optional(),
    })
  )
  .handler(async ({ data }) => {
    const user = await requireUser(["admin"]);
    applyPaymentDecision({
      paymentId: data.paymentId,
      decision: data.decision,
      reasonCode: data.reasonCode,
      actor: { id: user.id, name: user.name },
    });
    return { ok: true };
  });

/** Cancelled + paid registrations: mark the refund as processed. */
export const listRefunds = createServerFn({ method: "GET" }).handler(
  async () => {
    await requireUser(["admin"]);
    return db
      .select({
        code: tRegistration.code,
        amount: tPayment.amount,
        paymentId: tPayment.id,
        methodCode: tPayment.methodCode,
        eventName: mEvent.name,
        currencyCode: mEvent.currencyCode,
        fullName: mParticipant.fullName,
        cancelledAt: tRegistration.updatedAt,
      })
      .from(tRegistration)
      .innerJoin(tPayment, eq(tPayment.registrationId, tRegistration.id))
      .innerJoin(mEvent, eq(mEvent.id, tRegistration.eventId))
      .innerJoin(mParticipant, eq(mParticipant.id, tRegistration.participantId))
      .where(
        and(
          eq(tRegistration.statusCode, "CANCELLED"),
          eq(tPayment.statusCode, "VERIFIED")
        )
      )
      .all();
  }
);

export const processRefund = createServerFn({ method: "POST" })
  .validator(z.object({ code: z.string() }))
  .handler(async ({ data }) => {
    const user = await requireUser(["admin"]);
    const reg = db
      .select()
      .from(tRegistration)
      .where(eq(tRegistration.code, data.code))
      .get();
    if (!reg) {
      throw new Error("Registration not found.");
    }
    assertTransition(reg.statusCode, "REFUNDED");
    const now = new Date();
    const actor = { id: user.id, name: user.name };
    db.transaction((tx) => {
      tx.update(tRegistration)
        .set({ statusCode: "REFUNDED", updatedAt: now })
        .where(eq(tRegistration.id, reg.id))
        .run();
      tx.update(tPayment)
        .set({ statusCode: "REFUNDED", updatedAt: now })
        .where(
          and(
            eq(tPayment.registrationId, reg.id),
            eq(tPayment.statusCode, "VERIFIED")
          )
        )
        .run();
      writeAudit(tx, {
        entityType: "registration",
        entityId: reg.code,
        action: "REFUND",
        actor,
        oldValue: { status: reg.statusCode },
        newValue: { status: "REFUNDED" },
      });
    });
    return { ok: true };
  });

export const runExpirySweep = createServerFn({ method: "POST" }).handler(
  async () => {
    await requireUser([...STAFF]);
    return { expired: expireOverdue() };
  }
);

/* ------------------------------------------------------------------ */
/* Check-in                                                            */
/* ------------------------------------------------------------------ */

const QR_RE = /^TIKETKU:(?<code>TK-[A-Z0-9]+):(?<token>[a-f0-9]+)$/u;

export const listCheckinEvents = createServerFn({ method: "GET" }).handler(
  async () => {
    await requireUser(["admin"]);
    const events = db
      .select()
      .from(mEvent)
      .where(inArray(mEvent.statusCode, ["PUBLISHED", "CLOSED"]))
      .orderBy(mEvent.startsAt)
      .all();
    return events.map((e) => {
      const confirmed = Number(
        db
          .select({ c: sql<number>`count(*)` })
          .from(tRegistration)
          .where(
            and(
              eq(tRegistration.eventId, e.id),
              inArray(tRegistration.statusCode, ["CONFIRMED", "ATTENDED"])
            )
          )
          .get()?.c ?? 0
      );
      const attended = Number(
        db
          .select({ c: sql<number>`count(*)` })
          .from(tRegistration)
          .where(
            and(
              eq(tRegistration.eventId, e.id),
              eq(tRegistration.statusCode, "ATTENDED")
            )
          )
          .get()?.c ?? 0
      );
      return {
        id: e.id,
        name: e.name,
        startsAt: e.startsAt,
        confirmed,
        attended,
      };
    });
  }
);

export type CheckinResult =
  | { ok: true; code: string; name: string; ticket: string }
  | { ok: false; code?: string; name?: string; message: string };

/**
 * Accepts the QR payload (TIKETKU:<code>:<token>) or a typed registration
 * code. A QR scan must carry the right token; manual entry is for when the
 * camera can't read the code and is recorded as such.
 */
export const checkIn = createServerFn({ method: "POST" })
  .validator(z.object({ eventId: z.string(), input: z.string() }))
  .handler(async ({ data }): Promise<CheckinResult> => {
    const user = await requireUser(["admin"]);
    const raw = data.input.trim();
    const match = QR_RE.exec(raw);
    const code = (match?.groups?.code ?? raw).toUpperCase();
    const reg = db
      .select()
      .from(tRegistration)
      .where(eq(tRegistration.code, code))
      .get();
    if (!reg) {
      return { ok: false, message: `No ticket found for "${raw}".` };
    }
    if (match && match.groups?.token !== reg.qrToken) {
      return { ok: false, code, message: "This QR code is not genuine." };
    }
    const holder = resolveGolden(reg.participantId);
    const ticket = db
      .select()
      .from(mTicketType)
      .where(eq(mTicketType.ticketTypeKey, reg.ticketTypeKey))
      .get();
    const base = { code, name: holder?.fullName ?? "Unknown holder" };
    if (reg.eventId !== data.eventId) {
      const other = db
        .select()
        .from(mEvent)
        .where(eq(mEvent.id, reg.eventId))
        .get();
      return {
        ok: false,
        ...base,
        message: `This ticket is for ${other?.name ?? "another event"}.`,
      };
    }
    if (reg.statusCode === "ATTENDED") {
      const prev = db
        .select()
        .from(tCheckin)
        .where(eq(tCheckin.registrationId, reg.id))
        .get();
      return {
        ok: false,
        ...base,
        message: `Already checked in${prev ? ` at ${prev.checkedInAt.toLocaleTimeString("en-GB", { timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit" })} WIB` : ""}.`,
      };
    }
    if (reg.statusCode !== "CONFIRMED") {
      return {
        ok: false,
        ...base,
        message: `Entry refused: the registration is ${reg.statusCode.toLowerCase().replaceAll("_", " ")}.`,
      };
    }
    const now = new Date();
    db.transaction((tx) => {
      tx.insert(tCheckin)
        .values({
          id: crypto.randomUUID(),
          registrationId: reg.id,
          checkedInAt: now,
          checkedInBy: user.name,
          method: match ? "SCAN" : "MANUAL",
        })
        .run();
      tx.update(tRegistration)
        .set({ statusCode: "ATTENDED", updatedAt: now })
        .where(eq(tRegistration.id, reg.id))
        .run();
      writeAudit(tx, {
        entityType: "registration",
        entityId: reg.code,
        action: "CHECK_IN",
        actor: { id: user.id, name: user.name },
        oldValue: { status: "CONFIRMED" },
        newValue: { status: "ATTENDED", method: match ? "SCAN" : "MANUAL" },
      });
    });
    return { ok: true, ...base, ticket: ticket?.name ?? "" };
  });

/* ------------------------------------------------------------------ */
/* Reports                                                             */
/* ------------------------------------------------------------------ */

export const getSalesReport = createServerFn({ method: "GET" })
  .validator(
    z.object({
      dimension: z.enum(REPORT_DIMENSIONS).default("event"),
      from: z.string().optional(),
      to: z.string().optional(),
    })
  )
  .handler(async ({ data }) => {
    await requireUser([...STAFF]);
    return buildSalesReport(data.dimension, data.from, data.to);
  });
