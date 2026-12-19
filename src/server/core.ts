import { getRequestHeaders } from "@tanstack/react-start/server";
import { and, eq, lt } from "drizzle-orm";
import { db } from "@/db";
import type { Json } from "@/db/schema";
import {
  auditLog,
  mParticipant,
  refCrosswalk,
  tPayment,
  tRegistration,
} from "@/db/schema";
import type { Role } from "@/lib/auth";
import { auth } from "@/lib/auth";

export interface SessionUser {
  email: string;
  id: string;
  name: string;
  role: Role;
}

export const getSessionUser = async (
  headers?: Headers
): Promise<SessionUser | null> => {
  const session = await auth.api.getSession({
    headers: headers ?? getRequestHeaders(),
  });
  if (!session) {
    return null;
  }
  const u = session.user as typeof session.user & { role?: string };
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    role: (u.role ?? "participant") as Role,
  };
};

export const requireUser = async (roles?: Role[], headers?: Headers) => {
  const user = await getSessionUser(headers);
  if (!user) {
    throw new Error("Please sign in to continue.");
  }
  if (roles && !roles.includes(user.role)) {
    throw new Error("Your role does not have access to this action.");
  }
  return user;
};

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Executor = typeof db | Tx;

export const writeAudit = (
  exec: Executor,
  entry: {
    entityType: string;
    entityId: string;
    action: string;
    actor: { id: string | null; name: string };
    oldValue?: unknown;
    newValue?: unknown;
  }
) => {
  exec
    .insert(auditLog)
    .values({
      entityType: entry.entityType,
      entityId: entry.entityId,
      action: entry.action,
      actorId: entry.actor.id,
      actorName: entry.actor.name,
      oldValue: toJson(entry.oldValue),
      newValue: toJson(entry.newValue),
    })
    .run();
};

/** Normalise any value (Dates, undefined) into plain JSON for the audit log. */
const toJson = (value: unknown): Json =>
  value === undefined ? null : (JSON.parse(JSON.stringify(value)) as Json);

export const SYSTEM_ACTOR = { id: null, name: "System" } as const;

/** Translate an external code (e.g. a gateway status) to the internal code. */
export const crosswalk = (
  sourceSystem: string,
  domain: string,
  externalCode: string
) => {
  const row = db
    .select()
    .from(refCrosswalk)
    .where(
      and(
        eq(refCrosswalk.sourceSystem, sourceSystem),
        eq(refCrosswalk.domain, domain),
        eq(refCrosswalk.externalCode, externalCode),
        eq(refCrosswalk.isActive, true)
      )
    )
    .get();
  return row?.internalCode ?? null;
};

/** Follow merge pointers so a merged record always resolves to its golden record. */
export const resolveGolden = (participantId: string) => {
  let current = db
    .select()
    .from(mParticipant)
    .where(eq(mParticipant.id, participantId))
    .get();
  let hops = 0;
  while (current?.mergedIntoId && hops < 10) {
    const nextId: string = current.mergedIntoId;
    current = db
      .select()
      .from(mParticipant)
      .where(eq(mParticipant.id, nextId))
      .get();
    hops += 1;
  }
  return current ?? null;
};

export const getParticipantForUser = (userId: string) => {
  const own = db
    .select()
    .from(mParticipant)
    .where(eq(mParticipant.userId, userId))
    .get();
  return own ? resolveGolden(own.id) : null;
};

export const paymentWindowMs = () =>
  Number(process.env.PAYMENT_WINDOW_HOURS ?? "24") * 60 * 60 * 1000;

/**
 * Expire registrations that passed their payment deadline. Quota is released
 * automatically because only quota-holding statuses count against a ticket type.
 */
export const expireOverdue = () => {
  const now = new Date();
  const pendingIds = new Set(
    db
      .select({ id: tPayment.registrationId })
      .from(tPayment)
      .where(eq(tPayment.statusCode, "PENDING"))
      .all()
      .map((p) => p.id)
  );
  // A registration whose payment is already waiting for review is not expired:
  // the deadline applies to submitting payment, not to the admin's review.
  const overdue = db
    .select()
    .from(tRegistration)
    .where(
      and(
        eq(tRegistration.statusCode, "AWAITING_PAYMENT"),
        lt(tRegistration.expiresAt, now)
      )
    )
    .all()
    .filter((r) => !pendingIds.has(r.id));
  if (!overdue.length) {
    return 0;
  }
  db.transaction((tx) => {
    for (const reg of overdue) {
      tx.update(tRegistration)
        .set({ statusCode: "EXPIRED", updatedAt: now })
        .where(eq(tRegistration.id, reg.id))
        .run();
      writeAudit(tx, {
        entityType: "registration",
        entityId: reg.code,
        action: "EXPIRE",
        actor: SYSTEM_ACTOR,
        oldValue: { status: reg.statusCode },
        newValue: { status: "EXPIRED", reason: "Payment deadline passed" },
      });
    }
  });
  return overdue.length;
};

const globalForSweep = globalThis as unknown as { tiketkuSweep?: boolean };
if (!globalForSweep.tiketkuSweep) {
  globalForSweep.tiketkuSweep = true;
  setInterval(() => {
    try {
      expireOverdue();
    } catch {
      // The sweep is best effort; the lazy check on each request covers gaps.
    }
  }, 60_000).unref();
}
