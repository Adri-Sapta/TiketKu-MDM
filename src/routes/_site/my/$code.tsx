import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import {
  Check,
  Download,
  Landmark,
  QrCode,
  Upload,
  Wallet,
} from "lucide-react";
import type { FormEvent } from "react";
import { useEffect, useState } from "react";
import { EventWhen, Price, TicketStub, useAction } from "@/components/common";
import {
  Button,
  buttonClass,
  Field,
  Input,
  Notice,
  Select,
  StatusBadge,
} from "@/components/ui";
import { cn, formatDateTime, formatMoney } from "@/lib/format";
import { useRefs } from "@/lib/refs";
import {
  cancelMyRegistration,
  confirmRegistration,
  getMyRegistration,
  startGatewayPayment,
  submitTransferProof,
} from "@/server/booking.fns";

export const Route = createFileRoute("/_site/my/$code")({
  loader: ({ params }) => getMyRegistration({ data: { code: params.code } }),
  head: ({ params }) => ({ meta: [{ title: `${params.code} | TiketKu` }] }),
  component: RegistrationPage,
});

type Data = Awaited<ReturnType<typeof getMyRegistration>>;

const MAIN_PATH = ["DRAFT", "AWAITING_PAYMENT", "CONFIRMED", "ATTENDED"];

function RegistrationPage() {
  const data = Route.useLoaderData();
  const { registration: reg, event, venue, ticket } = data;
  const { label } = useRefs();
  const cancel = useAction(useServerFn(cancelMyRegistration));
  const [confirmCancel, setConfirmCancel] = useState(false);
  const canCancel = ["DRAFT", "AWAITING_PAYMENT", "CONFIRMED"].includes(
    reg.statusCode
  );

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <Link className="text-ink-soft hover:text-ink text-sm" to="/my">
        My tickets
      </Link>
      <div className="mt-3 mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold sm:text-3xl">{event.name}</h1>
          <p className="text-ink-soft mt-1">
            <EventWhen startsAt={event.startsAt} />, {venue?.name}
          </p>
        </div>
        <StatusBadge
          code={reg.statusCode}
          label={label("REGISTRATION_STATUS", reg.statusCode)}
        />
      </div>

      <StatusTrail status={reg.statusCode} />

      <div className="mt-8 flex flex-col gap-6">
        {reg.statusCode === "DRAFT" ? <DraftStep data={data} /> : null}
        {reg.statusCode === "AWAITING_PAYMENT" ? (
          <PaymentStep data={data} />
        ) : null}
        {["CONFIRMED", "ATTENDED"].includes(reg.statusCode) ? (
          <ETicket data={data} />
        ) : null}
        {reg.statusCode === "EXPIRED" ? (
          <Notice title="This order expired" tone="danger">
            Payment was not received before the deadline, so the seat went back
            on sale.{" "}
            <Link
              className="underline"
              params={{ eventId: event.id }}
              to="/events/$eventId"
            >
              Book again
            </Link>
            .
          </Notice>
        ) : null}
        {reg.statusCode === "CANCELLED" ? (
          <Notice title="Order cancelled">
            {data.payments.some((p) => p.statusCode === "VERIFIED")
              ? "Your refund request is with our team. The registration changes to refunded once the money is returned."
              : "Nothing was charged for this order."}
          </Notice>
        ) : null}
        {reg.statusCode === "REFUNDED" ? (
          <Notice title="Refunded" tone="success">
            {formatMoney(reg.amount, event.currencyCode)} was returned to you.
          </Notice>
        ) : null}

        <section className="border-line bg-surface rounded-xl border p-5">
          <h2 className="font-semibold">Order details</h2>
          <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
            <dt className="text-ink-soft">Order code</dt>
            <dd className="tabular font-medium">{reg.code}</dd>
            <dt className="text-ink-soft">Ticket</dt>
            <dd>
              {ticket?.name} ({label("TICKET_CLASS", ticket?.classCode)})
            </dd>
            <dt className="text-ink-soft">Price</dt>
            <dd>
              <Price amount={reg.amount} currency={event.currencyCode} />
            </dd>
            <dt className="text-ink-soft">Ordered</dt>
            <dd>{formatDateTime(reg.createdAt)}</dd>
          </dl>
          {data.payments.length ? (
            <>
              <h3 className="mt-5 text-sm font-medium">Payment attempts</h3>
              <ul className="mt-2 flex flex-col gap-2">
                {data.payments.map((p) => (
                  <li
                    className="bg-surface-2 flex flex-wrap items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm"
                    key={p.id}
                  >
                    <span>
                      {label("PAYMENT_METHOD", p.methodCode)},{" "}
                      {formatDateTime(p.createdAt)}
                      {p.rejectionReasonCode ? (
                        <span className="text-danger block">
                          {label("REJECTION_REASON", p.rejectionReasonCode)}
                        </span>
                      ) : null}
                    </span>
                    <StatusBadge
                      code={p.statusCode}
                      label={label("PAYMENT_STATUS", p.statusCode)}
                    />
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </section>

        {canCancel ? (
          <div className="flex flex-col items-start gap-2">
            {cancel.error ? (
              <Notice tone="danger">{cancel.error}</Notice>
            ) : null}
            {confirmCancel ? (
              <div className="border-danger/40 flex flex-wrap items-center gap-2 rounded-xl border p-3">
                <p className="text-sm">
                  {reg.statusCode === "CONFIRMED"
                    ? "Cancel this ticket and request a refund?"
                    : "Cancel this order and release the seat?"}
                </p>
                <Button
                  onClick={() => cancel.run({ data: { code: reg.code } })}
                  pending={cancel.pending}
                  size="sm"
                  variant="danger"
                >
                  Yes, cancel order
                </Button>
                <Button
                  onClick={() => setConfirmCancel(false)}
                  size="sm"
                  variant="ghost"
                >
                  Keep it
                </Button>
              </div>
            ) : (
              <Button
                onClick={() => setConfirmCancel(true)}
                size="sm"
                variant="ghost"
              >
                Cancel order
              </Button>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}

function StatusTrail({ status }: { status: string }) {
  const { label } = useRefs();
  const index = MAIN_PATH.indexOf(status);
  const offPath = index === -1;
  return (
    <ol
      aria-label="Order progress"
      className="flex flex-wrap items-center gap-2 text-sm"
    >
      {MAIN_PATH.map((step, i) => {
        const done = !offPath && i < index;
        const current = step === status;
        return (
          <li className="flex items-center gap-2" key={step}>
            <span
              aria-current={current ? "step" : undefined}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-3 py-1",
                current && "border-accent bg-accent text-accent-ink",
                done && "border-accent/40 text-accent",
                !(current || done) && "border-line text-ink-soft",
                offPath && "opacity-60"
              )}
            >
              {done ? <Check aria-hidden className="size-3.5" /> : null}
              {label("REGISTRATION_STATUS", step)}
            </span>
            {i < MAIN_PATH.length - 1 ? (
              <span aria-hidden className="bg-line h-px w-4" />
            ) : null}
          </li>
        );
      })}
      {offPath ? (
        <li className="ml-2">
          <StatusBadge
            code={status}
            label={label("REGISTRATION_STATUS", status)}
          />
        </li>
      ) : null}
    </ol>
  );
}

function DraftStep({ data }: { data: Data }) {
  const { registration: reg, event, currentPrice } = data;
  const confirm = useAction(useServerFn(confirmRegistration));
  return (
    <section className="border-accent/40 bg-surface rounded-xl border p-5">
      <h2 className="text-lg font-semibold">Review your order</h2>
      <p className="text-ink-soft mt-1 text-sm">
        Confirming holds your seat and starts a 24-hour payment window.
      </p>
      <p className="mt-4 text-2xl">
        <Price amount={currentPrice} currency={event.currencyCode} />
      </p>
      {currentPrice === reg.amount ? null : (
        <p className="text-warning mt-1 text-sm">
          The price changed since you started this order. You pay the current
          price.
        </p>
      )}
      {confirm.error ? (
        <Notice className="mt-4" tone="danger">
          {confirm.error}
        </Notice>
      ) : null}
      <Button
        className="mt-4"
        onClick={() => confirm.run({ data: { code: reg.code } })}
        pending={confirm.pending}
      >
        Confirm order and hold my seat
      </Button>
    </section>
  );
}

function Countdown({ until }: { until: Date }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  if (now === null) {
    return <span>before {formatDateTime(until)}</span>;
  }
  const ms = new Date(until).getTime() - now;
  if (ms <= 0) {
    return <span>now: the deadline has passed</span>;
  }
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  return (
    <span>
      within{" "}
      <span className="tabular font-semibold">
        {h}h {m}m
      </span>{" "}
      (by {formatDateTime(until)})
    </span>
  );
}

const METHODS = [
  {
    code: "BANK_TRANSFER",
    icon: Landmark,
    note: "Upload your receipt. Verified by our team.",
  },
  {
    code: "VIRTUAL_ACCOUNT",
    icon: Wallet,
    note: "Confirmed automatically by the gateway.",
  },
  {
    code: "QRIS",
    icon: QrCode,
    note: "Scan with any banking or e-wallet app.",
  },
  { code: "E_WALLET", icon: Wallet, note: "Pay from your e-wallet balance." },
] as const;

function PaymentStep({ data }: { data: Data }) {
  const { registration: reg, event, payments } = data;
  const { label, options } = useRefs();
  const pending = payments.find((p) => p.statusCode === "PENDING");
  const lastRejected =
    payments[0]?.statusCode === "REJECTED" ? payments[0] : null;
  const activeMethods = new Set(options("PAYMENT_METHOD").map((o) => o.code));
  const methods = METHODS.filter((m) => activeMethods.has(m.code));
  const [method, setMethod] = useState<string>(
    methods[0]?.code ?? "BANK_TRANSFER"
  );

  if (pending) {
    return (
      <section className="border-line bg-surface flex flex-col gap-3 rounded-xl border p-5">
        <Notice
          title="Payment received, waiting for verification"
          tone="warning"
        >
          {pending.methodCode === "BANK_TRANSFER"
            ? "Our team checks transfer receipts during the day. Your e-ticket appears here as soon as it is verified."
            : "The payment gateway has not confirmed this payment yet."}
        </Notice>
        {pending.externalRef ? (
          <Link
            className={buttonClass("secondary")}
            params={{ paymentId: pending.id }}
            to="/mockpay/$paymentId"
          >
            Open payment page
          </Link>
        ) : null}
      </section>
    );
  }

  return (
    <section className="border-accent/40 bg-surface rounded-xl border p-5">
      <h2 className="text-lg font-semibold">
        Pay <Price amount={reg.amount} currency={event.currencyCode} />
      </h2>
      <p className="text-warning mt-1 text-sm">
        Pay {reg.expiresAt ? <Countdown until={reg.expiresAt} /> : null} or the
        seat is released.
      </p>
      {lastRejected ? (
        <Notice
          className="mt-4"
          title="Your last payment was rejected"
          tone="danger"
        >
          Reason:{" "}
          {lastRejected.rejectionReasonCode
            ? label("REJECTION_REASON", lastRejected.rejectionReasonCode)
            : "declined by the payment gateway"}
          . Please pay again.
        </Notice>
      ) : null}
      <fieldset className="mt-5">
        <legend className="mb-2 text-sm font-medium">Payment method</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {methods.map((m) => (
            <label
              className={cn(
                "flex cursor-pointer gap-3 rounded-lg border p-3",
                method === m.code
                  ? "border-accent bg-accent-soft/50"
                  : "border-line"
              )}
              key={m.code}
            >
              <input
                checked={method === m.code}
                className="sr-only"
                name="method"
                onChange={() => setMethod(m.code)}
                type="radio"
                value={m.code}
              />
              <m.icon aria-hidden className="text-accent mt-0.5 size-5" />
              <span>
                <span className="block font-medium">
                  {label("PAYMENT_METHOD", m.code)}
                </span>
                <span className="text-ink-soft text-xs">{m.note}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="mt-5">
        {method === "BANK_TRANSFER" ? (
          <TransferForm data={data} />
        ) : (
          <GatewayStart code={reg.code} method={method} />
        )}
      </div>
    </section>
  );
}

function TransferForm({ data }: { data: Data }) {
  const { label } = useRefs();
  const submit = useAction(useServerFn(submitTransferProof));
  const [fileName, setFileName] = useState("");
  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    form.set("code", data.registration.code);
    await submit.run({ data: form });
  };
  return (
    <form className="flex flex-col gap-4" onSubmit={onSubmit}>
      <Field label="Account you transferred to">
        {(p) => (
          <Select
            {...p}
            defaultValue={data.bankAccounts[0]?.id}
            name="bankAccountId"
          >
            {data.bankAccounts.map((a) => (
              <option key={a.id} value={a.id}>
                {label("BANK", a.bankCode)} {a.accountNumber}, {a.accountHolder}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <Field
        hint="The account holder name shown on your receipt."
        label="Sender name"
      >
        {(p) => (
          <Input
            {...p}
            defaultValue={data.participant.fullName}
            name="payerName"
          />
        )}
      </Field>
      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-medium">Transfer receipt</span>
        <label className="border-line hover:border-accent flex cursor-pointer items-center gap-3 rounded-lg border border-dashed px-4 py-4">
          <Upload aria-hidden className="text-accent size-5" />
          <span className="text-sm">
            {fileName || "Choose a PNG, JPG, WebP or PDF up to 5 MB"}
          </span>
          <input
            accept="image/png,image/jpeg,image/webp,application/pdf"
            aria-label="Transfer receipt"
            className="sr-only"
            name="proof"
            onChange={(e) => setFileName(e.target.files?.[0]?.name ?? "")}
            type="file"
          />
        </label>
      </div>
      {submit.error ? <Notice tone="danger">{submit.error}</Notice> : null}
      <div>
        <Button pending={submit.pending} type="submit">
          Submit receipt
        </Button>
      </div>
    </form>
  );
}

function GatewayStart({ code, method }: { code: string; method: string }) {
  const navigate = useNavigate();
  const start = useAction(useServerFn(startGatewayPayment), {
    invalidate: false,
  });
  const onStart = async () => {
    const result = await start.run({
      data: { code, method: method as "VIRTUAL_ACCOUNT" | "QRIS" | "E_WALLET" },
    });
    if (result) {
      await navigate({
        to: "/mockpay/$paymentId",
        params: { paymentId: result.paymentId },
      });
    }
  };
  return (
    <div className="flex flex-col items-start gap-3">
      <p className="text-ink-soft text-sm">
        You will continue on the MockPay page, a local stand-in for a payment
        gateway such as Midtrans.
      </p>
      {start.error ? <Notice tone="danger">{start.error}</Notice> : null}
      <Button onClick={onStart} pending={start.pending}>
        Continue to payment
      </Button>
    </div>
  );
}

function ETicket({ data }: { data: Data }) {
  const {
    registration: reg,
    event,
    venue,
    ticket,
    participant,
    qrDataUrl,
    checkedInAt,
  } = data;
  const { label } = useRefs();
  return (
    <section aria-label="E-ticket" className="flex flex-col gap-3">
      <TicketStub
        className="shadow-[0_24px_48px_-28px_rgb(19_33_63/0.4)]"
        cutAt="62%"
        main={
          <div className="flex h-full flex-col gap-4">
            <p className="text-xl font-bold">{event.name}</p>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
              <dt className="text-ink-soft">Date</dt>
              <dd>
                <EventWhen startsAt={event.startsAt} />
              </dd>
              <dt className="text-ink-soft">Venue</dt>
              <dd>
                {venue?.name}, {label("CITY", venue?.cityCode)}
              </dd>
              <dt className="text-ink-soft">Ticket</dt>
              <dd>{ticket?.name}</dd>
              <dt className="text-ink-soft">Holder</dt>
              <dd className="font-medium">{participant.fullName}</dd>
            </dl>
          </div>
        }
        stub={
          <div className="flex flex-col items-center gap-2">
            {qrDataUrl ? (
              <img
                alt={`QR code for ticket ${reg.code}`}
                className="w-full max-w-40 rounded-md bg-white p-1"
                height={160}
                src={qrDataUrl}
                width={160}
              />
            ) : null}
            <span
              className="tabular text-accent font-bold"
              data-testid="ticket-code"
            >
              {reg.code}
            </span>
          </div>
        }
      />
      {checkedInAt ? (
        <Notice tone="success">
          Checked in at {formatDateTime(checkedInAt)}.
        </Notice>
      ) : (
        <p className="text-ink-soft text-sm">
          Show the QR code at the entrance. It can be scanned once.
        </p>
      )}
      <div>
        <a
          className={buttonClass("secondary")}
          href={`/api/tickets/${reg.code}`}
        >
          <Download aria-hidden className="size-4" />
          Download PDF
        </a>
      </div>
    </section>
  );
}
