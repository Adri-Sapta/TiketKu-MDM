import { createFileRoute } from "@tanstack/react-router";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { tPayment } from "@/db/schema";
import { signGatewayPayload } from "@/server/booking-core";
import { crosswalk, writeAudit } from "@/server/core";
import { applyPaymentDecision } from "@/server/ops-core";

const GATEWAY = { id: null, name: "MockPay gateway" };

const json = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

/**
 * Payment notification endpoint. The gateway's status vocabulary
 * (settlement, deny, expire…) is translated to TiketKu's internal payment
 * status through the reference data crosswalk, never hard-coded.
 */
export const Route = createFileRoute("/api/webhooks/mock-gateway")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const body = (await request.json()) as {
          order_id?: string;
          transaction_status?: string;
          signature_key?: string;
        };
        const ref = body.order_id ?? "";
        const external = body.transaction_status ?? "";
        if (signGatewayPayload(ref, external) !== body.signature_key) {
          return json(401, { message: "Invalid signature." });
        }
        const payment = db
          .select()
          .from(tPayment)
          .where(eq(tPayment.externalRef, ref))
          .get();
        if (!payment) {
          return json(404, { message: "Unknown order." });
        }
        const internal = crosswalk("MOCKPAY", "PAYMENT_STATUS", external);
        if (!internal) {
          writeAudit(db, {
            entityType: "payment",
            entityId: ref,
            action: "UNMAPPED_STATUS",
            actor: GATEWAY,
            newValue: { externalStatus: external },
          });
          return json(422, {
            message: `No crosswalk mapping for gateway status "${external}".`,
          });
        }
        if (internal === "PENDING") {
          return json(200, { message: "Still pending." });
        }
        if (internal !== "VERIFIED" && internal !== "REJECTED") {
          return json(200, { message: `Ignored status ${internal}.` });
        }
        try {
          applyPaymentDecision({
            paymentId: payment.id,
            decision: internal,
            actor: GATEWAY,
            externalStatus: external,
          });
        } catch (error) {
          return json(409, { message: (error as Error).message });
        }
        return json(200, {
          message:
            internal === "VERIFIED"
              ? `Gateway status "${external}" mapped to VERIFIED. Ticket confirmed.`
              : `Gateway status "${external}" mapped to REJECTED.`,
        });
      },
    },
  },
});
