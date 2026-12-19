import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { useAction } from "@/components/common";
import { Button, buttonClass, Notice } from "@/components/ui";
import { formatMoney } from "@/lib/format";
import { getGatewayCharge, simulateGatewayEvent } from "@/server/booking.fns";

export const Route = createFileRoute("/mockpay/$paymentId")({
  beforeLoad: ({ context, location }) => {
    if (!context.viewer) {
      throw redirect({ to: "/sign-in", search: { redirect: location.href } });
    }
  },
  loader: ({ params }) =>
    getGatewayCharge({ data: { paymentId: params.paymentId } }),
  head: () => ({ meta: [{ title: "MockPay checkout" }] }),
  component: MockPayPage,
});

const METHOD_NAME: Record<string, string> = {
  VIRTUAL_ACCOUNT: "Virtual account",
  QRIS: "QRIS",
  E_WALLET: "E-wallet",
};

/**
 * A deliberately different-looking page: it stands in for an external
 * payment gateway. Its buttons send signed webhooks back to TiketKu.
 */
function MockPayPage() {
  const { payment, registrationCode, qr } = Route.useLoaderData();
  const simulate = useAction(useServerFn(simulateGatewayEvent));
  const [message, setMessage] = useState<string | null>(null);
  const done = payment.statusCode !== "PENDING";

  const send = async (status: "settlement" | "deny" | "expire") => {
    const result = await simulate.run({
      data: { paymentId: payment.id, status },
    });
    if (result?.message) {
      setMessage(result.message);
    }
  };

  return (
    <div className="force-light min-h-dvh bg-[#eef2f0] px-4 py-10 text-[#10231c]">
      <div className="mx-auto max-w-md overflow-hidden rounded-2xl bg-white shadow-lg">
        <div className="flex items-center justify-between bg-[#0b6e4f] px-6 py-4 text-white">
          <span className="text-lg font-bold">MockPay</span>
          <span className="text-sm opacity-90">Sandbox</span>
        </div>
        <div className="flex flex-col gap-5 p-6">
          <div>
            <p className="text-sm text-[#4b6158]">Merchant</p>
            <p className="font-semibold">PT TiketKu Nusantara</p>
          </div>
          <div className="flex items-end justify-between">
            <div>
              <p className="text-sm text-[#4b6158]">Amount</p>
              <p className="tabular text-3xl font-bold">
                {formatMoney(payment.amount)}
              </p>
            </div>
            <p className="text-sm text-[#4b6158]">
              {METHOD_NAME[payment.methodCode]}
            </p>
          </div>
          {payment.vaNumber ? (
            <div className="rounded-lg bg-[#eef2f0] p-4">
              <p className="text-sm text-[#4b6158]">Virtual account number</p>
              <p
                className="tabular text-xl font-bold tracking-wider"
                data-testid="va-number"
              >
                {payment.vaNumber}
              </p>
            </div>
          ) : null}
          {qr ? (
            <img
              alt="Payment QR code"
              className="mx-auto rounded-lg border border-[#d5ded9] p-2"
              height={220}
              src={qr}
              width={220}
            />
          ) : null}
          <p className="tabular text-xs text-[#4b6158]">
            Order {payment.externalRef}
          </p>

          {message ? (
            <Notice tone={message.includes("VERIFIED") ? "success" : "warning"}>
              {message}
            </Notice>
          ) : null}
          {simulate.error ? (
            <Notice tone="danger">{simulate.error}</Notice>
          ) : null}

          {done || message ? (
            <Link
              className={buttonClass()}
              params={{ code: registrationCode }}
              to="/my/$code"
            >
              Return to TiketKu
            </Link>
          ) : (
            <div className="flex flex-col gap-2 border-t border-[#d5ded9] pt-5">
              <p className="text-sm text-[#4b6158]">
                Sandbox controls: choose what the payer does. MockPay then
                notifies TiketKu with a signed webhook.
              </p>
              <Button
                className="bg-[#0b6e4f] text-white hover:bg-[#095a41]"
                onClick={() => send("settlement")}
                pending={simulate.pending}
              >
                Pay now (settlement)
              </Button>
              <div className="grid grid-cols-2 gap-2">
                <Button onClick={() => send("deny")} variant="secondary">
                  Decline (deny)
                </Button>
                <Button onClick={() => send("expire")} variant="secondary">
                  Let it expire
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
