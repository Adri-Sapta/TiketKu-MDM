import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { CheckCircle2, ExternalLink, XCircle } from "lucide-react";
import { useState } from "react";
import { z } from "zod";
import { useAction } from "@/components/common";
import {
  Button,
  EmptyState,
  Notice,
  PageHeader,
  Panel,
  Select,
  StatusBadge,
  Table,
} from "@/components/ui";
import { cn, formatDateTime, formatMoney } from "@/lib/format";
import { useRefs } from "@/lib/refs";
import {
  listPayments,
  listRefunds,
  processRefund,
  reviewPayment,
} from "@/server/ops.fns";

const TABS = ["PENDING", "VERIFIED", "REJECTED", "REFUNDED", "ALL"] as const;

export const Route = createFileRoute("/console/payments")({
  validateSearch: z.object({ status: z.enum(TABS).optional() }),
  beforeLoad: ({ context }) => {
    if (context.viewer?.role !== "admin") {
      throw redirect({ to: "/console" });
    }
  },
  loaderDeps: ({ search }) => ({ status: search.status ?? "PENDING" }),
  loader: async ({ deps }) => ({
    payments: await listPayments({ data: { status: deps.status } }),
    refunds: await listRefunds(),
  }),
  component: PaymentsPage,
});

type Payment = Awaited<ReturnType<typeof listPayments>>[number];

function PaymentsPage() {
  const { payments, refunds } = Route.useLoaderData();
  const { status = "PENDING" } = Route.useSearch();
  const { label } = useRefs();
  return (
    <>
      <PageHeader
        description="Check each receipt against the expected amount and destination account. Gateway payments are verified automatically through the webhook."
        title="Payment verification"
      />
      <nav aria-label="Payment status" className="mb-5 flex flex-wrap gap-1">
        {TABS.map((t) => (
          <Link
            className={cn(
              "rounded-lg px-3 py-1.5 text-sm",
              status === t
                ? "bg-ink text-paper"
                : "text-ink-soft hover:bg-surface-2"
            )}
            key={t}
            search={{ status: t }}
            to="/console/payments"
          >
            {t === "ALL" ? "All" : label("PAYMENT_STATUS", t)}
          </Link>
        ))}
      </nav>

      {status === "PENDING" ? (
        <PendingList payments={payments} />
      ) : (
        <Panel>
          {payments.length ? (
            <Table
              head={[
                "Order",
                "Participant",
                "Method",
                "Amount",
                "Status",
                "Reviewed",
              ]}
            >
              {payments.map((p) => (
                <tr key={p.id}>
                  <td className="tabular">{p.registrationCode}</td>
                  <td>
                    {p.participantName}
                    <span className="text-ink-soft block text-xs">
                      {p.eventName}
                    </span>
                  </td>
                  <td>{label("PAYMENT_METHOD", p.methodCode)}</td>
                  <td className="tabular">
                    {formatMoney(p.amount, p.currencyCode)}
                  </td>
                  <td>
                    <StatusBadge
                      code={p.statusCode}
                      label={label("PAYMENT_STATUS", p.statusCode)}
                    />
                    {p.rejectionReasonCode ? (
                      <span className="text-ink-soft mt-1 block text-xs">
                        {label("REJECTION_REASON", p.rejectionReasonCode)}
                      </span>
                    ) : null}
                    {p.externalStatus ? (
                      <span className="text-ink-soft mt-1 block text-xs">
                        Gateway: {p.externalStatus}
                      </span>
                    ) : null}
                  </td>
                  <td className="text-ink-soft text-xs">
                    {p.reviewedBy ?? "Not yet"}
                  </td>
                </tr>
              ))}
            </Table>
          ) : (
            <EmptyState title="No payments with this status" />
          )}
        </Panel>
      )}

      <RefundsPanel refunds={refunds} />
    </>
  );
}

function PendingList({ payments }: { payments: Payment[] }) {
  if (!payments.length) {
    return (
      <EmptyState title="No payments to verify">
        New receipts appear here as participants upload them.
      </EmptyState>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      {payments.map((p) => (
        <PendingCard key={p.id} payment={p} />
      ))}
    </div>
  );
}

function PendingCard({ payment: p }: { payment: Payment }) {
  const { label, options } = useRefs();
  const review = useAction(useServerFn(reviewPayment));
  const [reason, setReason] = useState("");
  const amountMatches = p.amount === p.expectedAmount;
  const [bank, number] = p.account?.split("|") ?? [];
  const isImage = p.proofFile && !p.proofFile.endsWith(".pdf");
  return (
    <article
      className="border-line bg-surface grid gap-5 rounded-xl border p-5 md:grid-cols-[180px_1fr]"
      data-testid="pending-payment"
    >
      <div>
        {p.proofFile ? (
          <a
            className="group block"
            href={`/api/uploads/${p.proofFile}`}
            rel="noreferrer"
            target="_blank"
          >
            {isImage ? (
              <img
                alt={`Receipt for ${p.registrationCode}`}
                className="border-line aspect-[3/4] w-full rounded-lg border bg-white object-cover"
                height={240}
                src={`/api/uploads/${p.proofFile}`}
                width={180}
              />
            ) : (
              <span className="border-line text-ink-soft flex aspect-[3/4] items-center justify-center rounded-lg border text-sm">
                PDF receipt
              </span>
            )}
            <span className="text-accent mt-1 inline-flex items-center gap-1 text-xs">
              Open full size <ExternalLink aria-hidden className="size-3" />
            </span>
          </a>
        ) : (
          <span className="bg-surface-2 text-ink-soft flex aspect-[3/4] items-center justify-center rounded-lg p-3 text-center text-sm">
            Gateway payment ({p.externalRef})
          </span>
        )}
      </div>
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="font-semibold">{p.participantName}</p>
            <p className="text-ink-soft text-sm">
              {p.eventName}, order{" "}
              <span className="tabular">{p.registrationCode}</span>
            </p>
          </div>
          <p className="text-ink-soft text-xs">
            Submitted {formatDateTime(p.createdAt)}
          </p>
        </div>
        <dl className="grid gap-3 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-ink-soft">Expected amount</dt>
            <dd className="tabular font-semibold">
              {formatMoney(p.expectedAmount, p.currencyCode)}
            </dd>
            <dd
              className={cn(
                "mt-0.5 flex items-center gap-1 text-xs",
                amountMatches ? "text-success" : "text-danger"
              )}
            >
              {amountMatches ? (
                <CheckCircle2 aria-hidden className="size-3.5" />
              ) : (
                <XCircle aria-hidden className="size-3.5" />
              )}
              {amountMatches
                ? "Matches the order"
                : `Order shows ${formatMoney(p.amount)}`}
            </dd>
          </div>
          <div>
            <dt className="text-ink-soft">Method</dt>
            <dd>{label("PAYMENT_METHOD", p.methodCode)}</dd>
            {bank ? (
              <dd className="text-ink-soft text-xs">
                To {label("BANK", bank)} {number}
              </dd>
            ) : null}
          </div>
          <div>
            <dt className="text-ink-soft">Sender name</dt>
            <dd>{p.payerName ?? "Not provided"}</dd>
          </div>
        </dl>
        {review.error ? <Notice tone="danger">{review.error}</Notice> : null}
        <div className="border-line flex flex-wrap items-end gap-2 border-t pt-4">
          <Button
            onClick={() =>
              review.run({ data: { paymentId: p.id, decision: "VERIFIED" } })
            }
            pending={review.pending}
          >
            Verify payment
          </Button>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <label className="sr-only" htmlFor={`reason-${p.id}`}>
              Rejection reason
            </label>
            <Select
              className="w-60"
              id={`reason-${p.id}`}
              onChange={(e) => setReason(e.target.value)}
              value={reason}
            >
              <option value="">Choose a rejection reason</option>
              {options("REJECTION_REASON").map((o) => (
                <option key={o.code} value={o.code}>
                  {o.label}
                </option>
              ))}
            </Select>
            <Button
              disabled={!reason}
              onClick={() =>
                review.run({
                  data: {
                    paymentId: p.id,
                    decision: "REJECTED",
                    reasonCode: reason,
                  },
                })
              }
              variant="danger"
            >
              Reject
            </Button>
          </div>
        </div>
      </div>
    </article>
  );
}

function RefundsPanel({
  refunds,
}: {
  refunds: Awaited<ReturnType<typeof listRefunds>>;
}) {
  const refund = useAction(useServerFn(processRefund));
  const { label } = useRefs();
  if (!refunds.length) {
    return null;
  }
  return (
    <Panel
      className="mt-8"
      description="These tickets were cancelled after payment. Return the money, then mark the refund as done."
      title="Refunds to process"
    >
      {refund.error ? (
        <Notice className="mb-3" tone="danger">
          {refund.error}
        </Notice>
      ) : null}
      <Table head={["Order", "Participant", "Paid with", "Amount", ""]}>
        {refunds.map((r) => (
          <tr key={r.code}>
            <td className="tabular">{r.code}</td>
            <td>
              {r.fullName}
              <span className="text-ink-soft block text-xs">{r.eventName}</span>
            </td>
            <td>{label("PAYMENT_METHOD", r.methodCode)}</td>
            <td className="tabular">{formatMoney(r.amount, r.currencyCode)}</td>
            <td className="text-right">
              <Button
                onClick={() => refund.run({ data: { code: r.code } })}
                pending={refund.pending}
                size="sm"
                variant="secondary"
              >
                Mark refunded
              </Button>
            </td>
          </tr>
        ))}
      </Table>
    </Panel>
  );
}
