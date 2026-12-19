import { eq } from "drizzle-orm";
import { db } from "@/db";
import { tPayment, tRegistration } from "@/db/schema";
import { assertTransition } from "@/lib/status";
import { writeAudit } from "./core";

interface Actor {
  id: string | null;
  name: string;
}

/**
 * Apply a verification decision to a payment. VERIFIED confirms the
 * registration (and issues the e-ticket); REJECTED keeps the registration
 * waiting so the participant can pay again before the deadline.
 */
export const applyPaymentDecision = (params: {
  paymentId: string;
  decision: "VERIFIED" | "REJECTED";
  actor: Actor;
  reasonCode?: string | null;
  externalStatus?: string | null;
}) => {
  const payment = db
    .select()
    .from(tPayment)
    .where(eq(tPayment.id, params.paymentId))
    .get();
  if (!payment) {
    throw new Error("Payment not found.");
  }
  if (payment.statusCode !== "PENDING") {
    throw new Error(
      `This payment was already ${payment.statusCode.toLowerCase()}.`
    );
  }
  const registration = db
    .select()
    .from(tRegistration)
    .where(eq(tRegistration.id, payment.registrationId))
    .get();
  if (!registration) {
    throw new Error("Registration not found.");
  }
  if (
    params.decision === "REJECTED" &&
    !params.reasonCode &&
    !params.externalStatus
  ) {
    throw new Error("Choose a rejection reason.");
  }

  const now = new Date();
  db.transaction((tx) => {
    tx.update(tPayment)
      .set({
        statusCode: params.decision,
        rejectionReasonCode:
          params.decision === "REJECTED" ? (params.reasonCode ?? null) : null,
        externalStatus: params.externalStatus ?? payment.externalStatus,
        reviewedBy: params.actor.name,
        reviewedAt: now,
        updatedAt: now,
      })
      .where(eq(tPayment.id, payment.id))
      .run();
    writeAudit(tx, {
      entityType: "payment",
      entityId: registration.code,
      action: params.decision === "VERIFIED" ? "VERIFY" : "REJECT",
      actor: params.actor,
      oldValue: { status: payment.statusCode },
      newValue: {
        status: params.decision,
        reason: params.reasonCode ?? params.externalStatus ?? undefined,
      },
    });

    // A late payment for an expired or cancelled registration is recorded
    // but does not revive the registration; it is handled as a refund case.
    if (
      params.decision === "VERIFIED" &&
      registration.statusCode === "AWAITING_PAYMENT"
    ) {
      assertTransition(registration.statusCode, "CONFIRMED");
      tx.update(tRegistration)
        .set({ statusCode: "CONFIRMED", confirmedAt: now, updatedAt: now })
        .where(eq(tRegistration.id, registration.id))
        .run();
      writeAudit(tx, {
        entityType: "registration",
        entityId: registration.code,
        action: "CONFIRM",
        actor: params.actor,
        oldValue: { status: registration.statusCode },
        newValue: { status: "CONFIRMED", eTicket: "issued" },
      });
    }
  });
};
