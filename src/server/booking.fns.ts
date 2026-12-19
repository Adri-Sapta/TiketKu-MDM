import { mkdirSync, writeFileSync } from "node:fs";
import { extname, join } from "node:path";
import { createServerFn } from "@tanstack/react-start";
import { getRequestUrl } from "@tanstack/react-start/server";
import { and, desc, eq, inArray } from "drizzle-orm";
import QRCode from "qrcode";
import { z } from "zod";
import { db } from "@/db";
import {
  mBankAccount,
  mEvent,
  mParticipant,
  mTicketType,
  tCheckin,
  tPayment,
  tRegistration,
} from "@/db/schema";
import { newId, newQrToken, newRegistrationCode, randomCode } from "@/lib/ids";
import { assertTransition, QUOTA_HOLDING_STATUSES } from "@/lib/status";
import {
  GATEWAY_PAYMENT_TYPE,
  signGatewayPayload,
  UPLOAD_DIR,
} from "./booking-core";
import { currentVenue, heldSeats } from "./catalog-core";
import type { SessionUser } from "./core";
import {
  expireOverdue,
  getParticipantForUser,
  paymentWindowMs,
  requireUser,
  writeAudit,
} from "./core";

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const ALLOWED_PROOF_TYPES: Record<string, string> = {
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/webp": ".webp",
  "application/pdf": ".pdf",
};

const requireParticipant = async () => {
  const user = await requireUser(["participant"]);
  const participant = getParticipantForUser(user.id);
  if (!participant) {
    throw new Error("Complete your profile before booking tickets.");
  }
  return { user, participant };
};

/** All participant ids that resolve to this golden record (itself + merged). */
const ownedParticipantIds = (goldenId: string) => {
  const merged = db
    .select({ id: mParticipant.id })
    .from(mParticipant)
    .where(eq(mParticipant.mergedIntoId, goldenId))
    .all()
    .map((p) => p.id);
  return [goldenId, ...merged];
};

const loadOwnedRegistration = (code: string, participantId: string) => {
  const reg = db
    .select()
    .from(tRegistration)
    .where(eq(tRegistration.code, code))
    .get();
  if (
    !(reg && ownedParticipantIds(participantId).includes(reg.participantId))
  ) {
    throw new Error("Registration not found.");
  }
  return reg;
};

const actorOf = (user: SessionUser) => ({ id: user.id, name: user.name });

/* ------------------------------------------------------------------ */
/* Booking                                                             */
/* ------------------------------------------------------------------ */

export const createRegistration = createServerFn({ method: "POST" })
  .validator(z.object({ ticketTypeId: z.string() }))
  .handler(async ({ data }) => {
    const { user, participant } = await requireParticipant();
    const ticket = db
      .select()
      .from(mTicketType)
      .where(
        and(
          eq(mTicketType.ticketTypeId, data.ticketTypeId),
          eq(mTicketType.isCurrent, true)
        )
      )
      .get();
    if (!ticket) {
      throw new Error("This ticket type is no longer available.");
    }
    const event = db
      .select()
      .from(mEvent)
      .where(eq(mEvent.id, ticket.eventId))
      .get();
    if (event?.statusCode !== "PUBLISHED") {
      throw new Error("Ticket sales for this event are closed.");
    }
    const active = db
      .select()
      .from(tRegistration)
      .where(
        and(
          inArray(
            tRegistration.participantId,
            ownedParticipantIds(participant.id)
          ),
          eq(tRegistration.eventId, event.id),
          inArray(tRegistration.statusCode, [
            "DRAFT",
            ...QUOTA_HOLDING_STATUSES,
          ])
        )
      )
      .get();
    if (active) {
      return { code: active.code, existing: true };
    }
    const code = newRegistrationCode();
    db.insert(tRegistration)
      .values({
        id: newId(),
        code,
        participantId: participant.id,
        eventId: event.id,
        ticketTypeKey: ticket.ticketTypeKey,
        ticketTypeId: ticket.ticketTypeId,
        amount: ticket.price,
        statusCode: "DRAFT",
        qrToken: newQrToken(),
      })
      .run();
    writeAudit(db, {
      entityType: "registration",
      entityId: code,
      action: "CREATE",
      actor: actorOf(user),
      newValue: { status: "DRAFT", ticketTypeId: ticket.ticketTypeId },
    });
    return { code, existing: false };
  });

/** DRAFT → AWAITING_PAYMENT. Reserves a seat after an atomic quota check. */
export const confirmRegistration = createServerFn({ method: "POST" })
  .validator(z.object({ code: z.string() }))
  .handler(async ({ data }) => {
    const { user, participant } = await requireParticipant();
    expireOverdue();
    const reg = loadOwnedRegistration(data.code, participant.id);
    assertTransition(reg.statusCode, "AWAITING_PAYMENT");
    const now = new Date();
    const expiresAt = new Date(now.getTime() + paymentWindowMs());

    // better-sqlite3 transactions are synchronous and serialized, so the
    // count-then-update below cannot oversell a ticket type.
    db.transaction((tx) => {
      const ticket = tx
        .select()
        .from(mTicketType)
        .where(
          and(
            eq(mTicketType.ticketTypeId, reg.ticketTypeId),
            eq(mTicketType.isCurrent, true)
          )
        )
        .get();
      if (!ticket) {
        throw new Error("This ticket type is no longer available.");
      }
      const held =
        heldSeats([ticket.ticketTypeId]).get(ticket.ticketTypeId) ?? 0;
      if (held >= ticket.quota) {
        throw new Error("Sold out: there are no seats left for this ticket.");
      }
      tx.update(tRegistration)
        .set({
          statusCode: "AWAITING_PAYMENT",
          ticketTypeKey: ticket.ticketTypeKey,
          amount: ticket.price,
          expiresAt,
          updatedAt: now,
        })
        .where(eq(tRegistration.id, reg.id))
        .run();
      writeAudit(tx, {
        entityType: "registration",
        entityId: reg.code,
        action: "RESERVE",
        actor: actorOf(user),
        oldValue: { status: reg.statusCode },
        newValue: {
          status: "AWAITING_PAYMENT",
          amount: ticket.price,
          expiresAt: expiresAt.toISOString(),
        },
      });
    });
    return { ok: true };
  });

export const cancelMyRegistration = createServerFn({ method: "POST" })
  .validator(z.object({ code: z.string() }))
  .handler(async ({ data }) => {
    const { user, participant } = await requireParticipant();
    const reg = loadOwnedRegistration(data.code, participant.id);
    assertTransition(reg.statusCode, "CANCELLED");
    db.update(tRegistration)
      .set({ statusCode: "CANCELLED", updatedAt: new Date() })
      .where(eq(tRegistration.id, reg.id))
      .run();
    writeAudit(db, {
      entityType: "registration",
      entityId: reg.code,
      action: "CANCEL",
      actor: actorOf(user),
      oldValue: { status: reg.statusCode },
      newValue: {
        status: "CANCELLED",
        refund: reg.statusCode === "CONFIRMED" ? "requested" : "not needed",
      },
    });
    return { ok: true };
  });

/* ------------------------------------------------------------------ */
/* Reading                                                             */
/* ------------------------------------------------------------------ */

export const listMyRegistrations = createServerFn({ method: "GET" }).handler(
  async () => {
    const { participant } = await requireParticipant();
    expireOverdue();
    const rows = db
      .select({ reg: tRegistration, event: mEvent, ticket: mTicketType })
      .from(tRegistration)
      .innerJoin(mEvent, eq(mEvent.id, tRegistration.eventId))
      .innerJoin(
        mTicketType,
        eq(mTicketType.ticketTypeKey, tRegistration.ticketTypeKey)
      )
      .where(
        inArray(
          tRegistration.participantId,
          ownedParticipantIds(participant.id)
        )
      )
      .orderBy(desc(tRegistration.createdAt))
      .all();
    return rows.map(({ reg, event, ticket }) => ({
      code: reg.code,
      statusCode: reg.statusCode,
      amount: reg.amount,
      expiresAt: reg.expiresAt,
      createdAt: reg.createdAt,
      eventId: event.id,
      eventName: event.name,
      startsAt: event.startsAt,
      currencyCode: event.currencyCode,
      ticketName: ticket.name,
      venueName: currentVenue(event.venueId)?.name ?? "",
    }));
  }
);

export const getMyRegistration = createServerFn({ method: "GET" })
  .validator(z.object({ code: z.string() }))
  .handler(async ({ data }) => {
    const { participant } = await requireParticipant();
    expireOverdue();
    const reg = loadOwnedRegistration(data.code, participant.id);
    const event = db
      .select()
      .from(mEvent)
      .where(eq(mEvent.id, reg.eventId))
      .get();
    if (!event) {
      throw new Error("Event not found.");
    }
    const ticket = db
      .select()
      .from(mTicketType)
      .where(eq(mTicketType.ticketTypeKey, reg.ticketTypeKey))
      .get();
    const currentTicket = db
      .select()
      .from(mTicketType)
      .where(
        and(
          eq(mTicketType.ticketTypeId, reg.ticketTypeId),
          eq(mTicketType.isCurrent, true)
        )
      )
      .get();
    const payments = db
      .select()
      .from(tPayment)
      .where(eq(tPayment.registrationId, reg.id))
      .orderBy(desc(tPayment.createdAt))
      .all();
    const bankAccounts = db
      .select()
      .from(mBankAccount)
      .where(eq(mBankAccount.isActive, true))
      .all();
    const checkin = db
      .select()
      .from(tCheckin)
      .where(eq(tCheckin.registrationId, reg.id))
      .get();
    const hasTicket = ["CONFIRMED", "ATTENDED"].includes(reg.statusCode);
    const qrDataUrl = hasTicket
      ? await QRCode.toDataURL(`TIKETKU:${reg.code}:${reg.qrToken}`, {
          margin: 1,
          width: 320,
          color: { dark: "#13213f", light: "#ffffff" },
        })
      : null;
    return {
      registration: {
        code: reg.code,
        statusCode: reg.statusCode,
        amount: reg.amount,
        expiresAt: reg.expiresAt,
        createdAt: reg.createdAt,
        confirmedAt: reg.confirmedAt,
      },
      participant: {
        fullName: participant.fullName,
        email: participant.email,
      },
      event,
      venue: currentVenue(event.venueId),
      ticket,
      currentPrice: currentTicket?.price ?? ticket?.price ?? reg.amount,
      payments: payments.map((p) => ({
        id: p.id,
        methodCode: p.methodCode,
        amount: p.amount,
        statusCode: p.statusCode,
        vaNumber: p.vaNumber,
        externalRef: p.externalRef,
        rejectionReasonCode: p.rejectionReasonCode,
        hasProof: Boolean(p.proofFile),
        createdAt: p.createdAt,
        reviewedAt: p.reviewedAt,
      })),
      bankAccounts,
      checkedInAt: checkin?.checkedInAt ?? null,
      qrDataUrl,
    };
  });

/* ------------------------------------------------------------------ */
/* Payment                                                             */
/* ------------------------------------------------------------------ */

const assertCanPay = (reg: typeof tRegistration.$inferSelect) => {
  if (reg.statusCode !== "AWAITING_PAYMENT") {
    throw new Error("This registration is not waiting for payment.");
  }
  const pending = db
    .select()
    .from(tPayment)
    .where(
      and(
        eq(tPayment.registrationId, reg.id),
        eq(tPayment.statusCode, "PENDING")
      )
    )
    .get();
  if (pending) {
    throw new Error("A payment is already being processed for this ticket.");
  }
};

/** Manual bank transfer with an uploaded proof (image or PDF). */
export const submitTransferProof = createServerFn({ method: "POST" })
  .validator((input: FormData) => {
    if (!(input instanceof FormData)) {
      throw new Error("Expected form data.");
    }
    const file = input.get("proof");
    return {
      code: String(input.get("code") ?? ""),
      bankAccountId: String(input.get("bankAccountId") ?? ""),
      payerName: String(input.get("payerName") ?? "").trim(),
      proof: file instanceof File ? file : null,
    };
  })
  .handler(async ({ data }) => {
    const { user, participant } = await requireParticipant();
    expireOverdue();
    const reg = loadOwnedRegistration(data.code, participant.id);
    assertCanPay(reg);
    const account = db
      .select()
      .from(mBankAccount)
      .where(
        and(
          eq(mBankAccount.id, data.bankAccountId),
          eq(mBankAccount.isActive, true)
        )
      )
      .get();
    if (!account) {
      throw new Error("Choose the account you transferred to.");
    }
    if (data.payerName.length < 3) {
      throw new Error("Enter the name on the sending account.");
    }
    if (!data.proof || data.proof.size === 0) {
      throw new Error("Attach your transfer receipt.");
    }
    const ext = ALLOWED_PROOF_TYPES[data.proof.type];
    if (!ext) {
      throw new Error("Upload the receipt as PNG, JPG, WebP or PDF.");
    }
    if (data.proof.size > MAX_UPLOAD_BYTES) {
      throw new Error("The receipt must be 5 MB or smaller.");
    }
    mkdirSync(UPLOAD_DIR, { recursive: true });
    const fileName = `${newId()}${ext || extname(data.proof.name)}`;
    writeFileSync(
      join(UPLOAD_DIR, fileName),
      Buffer.from(await data.proof.arrayBuffer())
    );
    db.insert(tPayment)
      .values({
        id: newId(),
        registrationId: reg.id,
        methodCode: "BANK_TRANSFER",
        amount: reg.amount,
        statusCode: "PENDING",
        bankAccountId: account.id,
        payerName: data.payerName,
        proofFile: fileName,
      })
      .run();
    writeAudit(db, {
      entityType: "payment",
      entityId: reg.code,
      action: "SUBMIT",
      actor: actorOf(user),
      newValue: { method: "BANK_TRANSFER", status: "PENDING" },
    });
    return { ok: true };
  });

/** Create a virtual account / QRIS / e-wallet charge at the mock gateway. */
export const startGatewayPayment = createServerFn({ method: "POST" })
  .validator(
    z.object({
      code: z.string(),
      method: z.enum(["VIRTUAL_ACCOUNT", "QRIS", "E_WALLET"]),
    })
  )
  .handler(async ({ data }) => {
    const { user, participant } = await requireParticipant();
    expireOverdue();
    const reg = loadOwnedRegistration(data.code, participant.id);
    assertCanPay(reg);
    const id = newId();
    const externalRef = `MP-${randomCode(10)}`;
    db.insert(tPayment)
      .values({
        id,
        registrationId: reg.id,
        methodCode: data.method,
        amount: reg.amount,
        statusCode: "PENDING",
        vaNumber:
          data.method === "VIRTUAL_ACCOUNT"
            ? `8808${String(Date.now()).slice(-10)}`
            : null,
        externalRef,
        externalStatus: "pending",
      })
      .run();
    writeAudit(db, {
      entityType: "payment",
      entityId: reg.code,
      action: "SUBMIT",
      actor: actorOf(user),
      newValue: { method: data.method, status: "PENDING", externalRef },
    });
    return { paymentId: id };
  });

export const getGatewayCharge = createServerFn({ method: "GET" })
  .validator(z.object({ paymentId: z.string() }))
  .handler(async ({ data }) => {
    const { participant } = await requireParticipant();
    const payment = db
      .select()
      .from(tPayment)
      .where(eq(tPayment.id, data.paymentId))
      .get();
    if (!payment?.externalRef) {
      throw new Error("Charge not found.");
    }
    const reg = db
      .select()
      .from(tRegistration)
      .where(eq(tRegistration.id, payment.registrationId))
      .get();
    if (
      !(reg && ownedParticipantIds(participant.id).includes(reg.participantId))
    ) {
      throw new Error("Charge not found.");
    }
    const qr =
      payment.methodCode === "VIRTUAL_ACCOUNT"
        ? null
        : await QRCode.toDataURL(
            `00020101021226MOCKPAY${payment.externalRef}5303360540${payment.amount}`,
            { margin: 1, width: 260 }
          );
    return {
      payment: {
        id: payment.id,
        methodCode: payment.methodCode,
        amount: payment.amount,
        statusCode: payment.statusCode,
        externalRef: payment.externalRef,
        externalStatus: payment.externalStatus,
        vaNumber: payment.vaNumber,
      },
      registrationCode: reg.code,
      qr,
    };
  });

/**
 * Plays the role of the payment provider: posts a signed notification to
 * TiketKu's webhook, exactly as a real gateway would after the payer acts.
 */
export const simulateGatewayEvent = createServerFn({ method: "POST" })
  .validator(
    z.object({
      paymentId: z.string(),
      status: z.enum(["settlement", "deny", "expire"]),
    })
  )
  .handler(async ({ data }) => {
    const { participant } = await requireParticipant();
    const payment = db
      .select()
      .from(tPayment)
      .where(eq(tPayment.id, data.paymentId))
      .get();
    const reg = payment
      ? db
          .select()
          .from(tRegistration)
          .where(eq(tRegistration.id, payment.registrationId))
          .get()
      : null;
    if (
      !(
        payment?.externalRef &&
        reg &&
        ownedParticipantIds(participant.id).includes(reg.participantId)
      )
    ) {
      throw new Error("Charge not found.");
    }
    const { origin } = new URL(getRequestUrl());
    const response = await fetch(`${origin}/api/webhooks/mock-gateway`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        order_id: payment.externalRef,
        transaction_status: data.status,
        payment_type: GATEWAY_PAYMENT_TYPE[payment.methodCode] ?? "gopay",
        gross_amount: payment.amount,
        signature_key: signGatewayPayload(payment.externalRef, data.status),
      }),
    });
    const body = (await response.json()) as { message?: string };
    if (!response.ok) {
      throw new Error(body.message ?? "The gateway notification failed.");
    }
    return { ok: true, message: body.message };
  });
