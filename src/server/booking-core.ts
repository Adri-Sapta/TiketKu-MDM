import { createHash } from "node:crypto";

export const UPLOAD_DIR = "./data/uploads";

export const GATEWAY_PAYMENT_TYPE: Record<string, string> = {
  VIRTUAL_ACCOUNT: "bank_transfer",
  QRIS: "qris",
  E_WALLET: "gopay",
};

export const signGatewayPayload = (externalRef: string, status: string) =>
  createHash("sha256")
    .update(
      `${externalRef}${status}${process.env.MOCKPAY_SERVER_KEY ?? "mockpay-local-server-key"}`
    )
    .digest("hex");
