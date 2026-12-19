/** Registration state machine, straight from the TiketKu process design. */
export const REGISTRATION_TRANSITIONS: Record<string, readonly string[]> = {
  DRAFT: ["AWAITING_PAYMENT", "CANCELLED"],
  AWAITING_PAYMENT: ["CONFIRMED", "EXPIRED", "CANCELLED"],
  CONFIRMED: ["ATTENDED", "CANCELLED"],
  CANCELLED: ["REFUNDED"],
  ATTENDED: [],
  EXPIRED: [],
  REFUNDED: [],
};

/** Statuses that hold a seat against the ticket quota. */
export const QUOTA_HOLDING_STATUSES = [
  "AWAITING_PAYMENT",
  "CONFIRMED",
  "ATTENDED",
] as const;

export const canTransition = (from: string, to: string) =>
  REGISTRATION_TRANSITIONS[from]?.includes(to) ?? false;

export const assertTransition = (from: string, to: string) => {
  if (!canTransition(from, to)) {
    throw new Error(`A registration cannot move from ${from} to ${to}.`);
  }
};

export type Tone = "neutral" | "info" | "success" | "warning" | "danger";

export const STATUS_TONE: Record<string, Tone> = {
  DRAFT: "neutral",
  AWAITING_PAYMENT: "warning",
  CONFIRMED: "success",
  ATTENDED: "info",
  CANCELLED: "neutral",
  EXPIRED: "danger",
  REFUNDED: "neutral",
  PENDING: "warning",
  VERIFIED: "success",
  REJECTED: "danger",
  SUBMITTED: "warning",
  APPROVED: "success",
  OPEN: "warning",
  MERGED: "info",
  DISMISSED: "neutral",
  PUBLISHED: "success",
  CLOSED: "neutral",
  COMPLETED: "info",
  ACTIVE: "success",
};
