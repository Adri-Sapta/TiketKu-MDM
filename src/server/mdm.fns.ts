import { createServerFn } from "@tanstack/react-start";
import { and, desc, eq, inArray, like, or, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  auditLog,
  mdmChangeRequest,
  mdmMatchCandidate,
  mEvent,
  mOrganizer,
  mParticipant,
  mTicketType,
  mVenue,
  tRegistration,
} from "@/db/schema";
import { checkParticipant, isValidTaxId, PARTICIPANT_FIELDS } from "@/lib/dq";
import { requireUser, writeAudit } from "./core";
import { closeCandidatesFor, scanDuplicates } from "./mdm-core";

const STAFF = ["admin", "steward"] as const;

/* ------------------------------------------------------------------ */
/* Participant master                                                  */
/* ------------------------------------------------------------------ */

export const listParticipants = createServerFn({ method: "GET" })
  .validator(
    z.object({
      q: z.string().optional(),
      view: z.enum(["all", "issues", "merged", "unverified"]).default("all"),
    })
  )
  .handler(async ({ data }) => {
    await requireUser([...STAFF]);
    const q = data.q?.trim();
    const rows = db
      .select()
      .from(mParticipant)
      .where(
        q
          ? or(
              like(mParticipant.fullName, `%${q}%`),
              like(mParticipant.email, `%${q}%`),
              like(mParticipant.phone, `%${q}%`)
            )
          : undefined
      )
      .orderBy(mParticipant.fullName)
      .all();
    const regCounts = new Map(
      db
        .select({ id: tRegistration.participantId, c: sql<number>`count(*)` })
        .from(tRegistration)
        .groupBy(tRegistration.participantId)
        .all()
        .map((r) => [r.id, Number(r.c)])
    );
    const openPairs = db
      .select()
      .from(mdmMatchCandidate)
      .where(eq(mdmMatchCandidate.status, "OPEN"))
      .all();
    const inDuplicate = new Set(
      openPairs.flatMap((c) => [c.participantAId, c.participantBId])
    );
    return rows
      .map((p) => ({
        ...p,
        issues: p.status === "ACTIVE" ? checkParticipant(p) : [],
        registrations: regCounts.get(p.id) ?? 0,
        possibleDuplicate: inDuplicate.has(p.id),
      }))
      .filter((p) => {
        switch (data.view) {
          case "issues":
            return p.issues.length > 0;
          case "merged":
            return p.status === "MERGED";
          case "unverified":
            return p.status === "ACTIVE" && !p.isVerified;
          default:
            return true;
        }
      });
  });

export const verifyParticipant = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.string() }))
  .handler(async ({ data }) => {
    const user = await requireUser(["steward"]);
    const p = db
      .select()
      .from(mParticipant)
      .where(eq(mParticipant.id, data.id))
      .get();
    if (!p) {
      throw new Error("Participant not found.");
    }
    const issues = checkParticipant(p);
    if (issues.length) {
      throw new Error(
        `Fix the data first: ${issues.map((i) => i.message).join(" ")}`
      );
    }
    db.update(mParticipant)
      .set({ isVerified: true, updatedAt: new Date() })
      .where(eq(mParticipant.id, data.id))
      .run();
    writeAudit(db, {
      entityType: "participant",
      entityId: data.id,
      action: "VERIFY",
      actor: { id: user.id, name: user.name },
      oldValue: { isVerified: false },
      newValue: { isVerified: true },
    });
    return { ok: true };
  });

/* ------------------------------------------------------------------ */
/* Matching & merging                                                  */
/* ------------------------------------------------------------------ */

export const listMatchCandidates = createServerFn({ method: "GET" })
  .validator(z.object({ status: z.string().default("OPEN") }))
  .handler(async ({ data }) => {
    await requireUser([...STAFF]);
    const candidates = db
      .select()
      .from(mdmMatchCandidate)
      .where(eq(mdmMatchCandidate.status, data.status))
      .orderBy(desc(mdmMatchCandidate.score))
      .all();
    const ids = candidates.flatMap((c) => [c.participantAId, c.participantBId]);
    const people = ids.length
      ? db
          .select()
          .from(mParticipant)
          .where(inArray(mParticipant.id, ids))
          .all()
      : [];
    const regCounts = new Map(
      ids.length
        ? db
            .select({
              id: tRegistration.participantId,
              c: sql<number>`count(*)`,
            })
            .from(tRegistration)
            .where(inArray(tRegistration.participantId, ids))
            .groupBy(tRegistration.participantId)
            .all()
            .map((r) => [r.id, Number(r.c)])
        : []
    );
    const withCount = (id: string) => {
      const p = people.find((x) => x.id === id);
      return p ? { ...p, registrations: regCounts.get(id) ?? 0 } : null;
    };
    return candidates
      .map((c) => ({
        ...c,
        a: withCount(c.participantAId),
        b: withCount(c.participantBId),
      }))
      .filter((c) => c.a && c.b);
  });

export const scanForDuplicates = createServerFn({ method: "POST" }).handler(
  async () => {
    await requireUser(["steward"]);
    return { created: scanDuplicates() };
  }
);

export const dismissCandidate = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.string() }))
  .handler(async ({ data }) => {
    const user = await requireUser(["steward"]);
    db.update(mdmMatchCandidate)
      .set({
        status: "DISMISSED",
        resolvedBy: user.name,
        resolvedAt: new Date(),
      })
      .where(eq(mdmMatchCandidate.id, data.id))
      .run();
    writeAudit(db, {
      entityType: "match_candidate",
      entityId: data.id,
      action: "DISMISS",
      actor: { id: user.id, name: user.name },
      newValue: { status: "DISMISSED", note: "Not the same person" },
    });
    return { ok: true };
  });

const fieldChoice = z.enum(["a", "b"]);

/**
 * Merge two records into one golden record. The steward picks the survivor
 * and, per attribute, which record's value to keep. The other record is
 * marked MERGED and points at the survivor; its registrations move across.
 */
export const mergeCandidate = createServerFn({ method: "POST" })
  .validator(
    z.object({
      candidateId: z.string(),
      survivor: fieldChoice,
      fields: z.record(z.string(), fieldChoice),
    })
  )
  .handler(async ({ data }) => {
    const user = await requireUser(["steward"]);
    const candidate = db
      .select()
      .from(mdmMatchCandidate)
      .where(eq(mdmMatchCandidate.id, data.candidateId))
      .get();
    if (candidate?.status !== "OPEN") {
      throw new Error("This match was already resolved.");
    }
    const a = db
      .select()
      .from(mParticipant)
      .where(eq(mParticipant.id, candidate.participantAId))
      .get();
    const b = db
      .select()
      .from(mParticipant)
      .where(eq(mParticipant.id, candidate.participantBId))
      .get();
    if (!(a && b) || a.status !== "ACTIVE" || b.status !== "ACTIVE") {
      throw new Error("Both records must still be active to merge.");
    }
    const survivor = data.survivor === "a" ? a : b;
    const retired = data.survivor === "a" ? b : a;
    const golden: Record<string, string | null> = {};
    for (const field of PARTICIPANT_FIELDS) {
      const pick = data.fields[field] ?? data.survivor;
      golden[field] = (pick === "a" ? a : b)[field];
    }
    const issues = checkParticipant(golden).filter((i) => i.rule === "FORMAT");
    if (issues.length) {
      throw new Error(
        `The golden record would be invalid: ${issues[0].message}`
      );
    }
    const now = new Date();
    const actor = { id: user.id, name: user.name };
    db.transaction((tx) => {
      tx.update(mParticipant)
        .set({
          ...golden,
          // Keep the login link: if only the retired record has one, move it.
          userId: survivor.userId ?? retired.userId,
          isVerified: survivor.isVerified || retired.isVerified,
          updatedAt: now,
        })
        .where(eq(mParticipant.id, survivor.id))
        .run();
      tx.update(mParticipant)
        .set({
          status: "MERGED",
          mergedIntoId: survivor.id,
          userId: survivor.userId ? retired.userId : null,
          updatedAt: now,
        })
        .where(eq(mParticipant.id, retired.id))
        .run();
      tx.update(tRegistration)
        .set({ participantId: survivor.id, updatedAt: now })
        .where(eq(tRegistration.participantId, retired.id))
        .run();
      tx.update(mdmMatchCandidate)
        .set({ status: "MERGED", resolvedBy: user.name, resolvedAt: now })
        .where(eq(mdmMatchCandidate.id, candidate.id))
        .run();
      writeAudit(tx, {
        entityType: "participant",
        entityId: survivor.id,
        action: "MERGE",
        actor,
        oldValue: {
          survivor: Object.fromEntries(
            PARTICIPANT_FIELDS.map((f) => [f, survivor[f]])
          ),
          retired: {
            id: retired.id,
            ...Object.fromEntries(
              PARTICIPANT_FIELDS.map((f) => [f, retired[f]])
            ),
          },
        },
        newValue: { golden, mergedFrom: retired.id },
      });
    });
    closeCandidatesFor(retired.id, user.name);
    return { ok: true, survivorId: survivor.id };
  });

/* ------------------------------------------------------------------ */
/* Data quality dashboard                                              */
/* ------------------------------------------------------------------ */

export const getQualityDashboard = createServerFn({ method: "GET" }).handler(
  async () => {
    await requireUser([...STAFF]);
    const participants = db
      .select()
      .from(mParticipant)
      .where(eq(mParticipant.status, "ACTIVE"))
      .all();
    const total = participants.length;
    const completeness = PARTICIPANT_FIELDS.map((field) => ({
      field,
      filled: participants.filter((p) => Boolean(p[field])).length,
      total,
    }));
    const checks = participants.map((p) => ({
      p,
      issues: checkParticipant(p),
    }));
    const invalid = checks.filter(({ issues }) =>
      issues.some((i) => i.rule === "FORMAT")
    );
    const incomplete = checks.filter(({ issues }) =>
      issues.some((i) => i.rule === "COMPLETENESS")
    );
    const complete = checks.filter(({ issues }) => issues.length === 0).length;
    const unverified = participants.filter((p) => !p.isVerified).length;
    const openDuplicates = Number(
      db
        .select({ c: sql<number>`count(*)` })
        .from(mdmMatchCandidate)
        .where(eq(mdmMatchCandidate.status, "OPEN"))
        .get()?.c ?? 0
    );
    const merged = Number(
      db
        .select({ c: sql<number>`count(*)` })
        .from(mParticipant)
        .where(eq(mParticipant.status, "MERGED"))
        .get()?.c ?? 0
    );
    const duplicateRecords = new Set(
      db
        .select()
        .from(mdmMatchCandidate)
        .where(eq(mdmMatchCandidate.status, "OPEN"))
        .all()
        .flatMap((c) => [c.participantAId, c.participantBId])
    ).size;

    const organizers = db.select().from(mOrganizer).all();
    const venues = db
      .select()
      .from(mVenue)
      .where(eq(mVenue.isCurrent, true))
      .all();
    const events = db.select().from(mEvent).all();
    const tickets = db
      .select()
      .from(mTicketType)
      .where(eq(mTicketType.isCurrent, true))
      .all();
    const capacityBreaches = events
      .map((e) => {
        const venue = venues.find((v) => v.venueId === e.venueId);
        const quota = tickets
          .filter((t) => t.eventId === e.id)
          .reduce((s, t) => s + t.quota, 0);
        return { event: e.name, capacity: venue?.capacity ?? 0, quota };
      })
      .filter((x) => x.quota > x.capacity);
    const pendingChanges = Number(
      db
        .select({ c: sql<number>`count(*)` })
        .from(mdmChangeRequest)
        .where(eq(mdmChangeRequest.status, "SUBMITTED"))
        .get()?.c ?? 0
    );

    const ruleCounts = new Map<string, number>();
    for (const { issues } of checks) {
      for (const i of issues.filter((x) => x.rule === "FORMAT")) {
        ruleCounts.set(i.message, (ruleCounts.get(i.message) ?? 0) + 1);
      }
    }

    return {
      participants: {
        total,
        complete,
        completeness,
        invalid: invalid.map(({ p, issues }) => ({
          id: p.id,
          fullName: p.fullName,
          issues: issues
            .filter((i) => i.rule === "FORMAT")
            .map((i) => i.message),
        })),
        incomplete: incomplete.length,
        unverified,
        openDuplicates,
        duplicateRecords,
        merged,
        ruleCounts: [...ruleCounts.entries()].map(([message, count]) => ({
          message,
          count,
        })),
      },
      organizers: {
        total: organizers.length,
        unverified: organizers.filter((o) => !o.isVerified).length,
        invalidTaxId: organizers.filter(
          (o) => !(o.taxId && isValidTaxId(o.taxId))
        ).length,
      },
      capacityBreaches,
      pendingChanges,
    };
  }
);

/* ------------------------------------------------------------------ */
/* Audit trail                                                         */
/* ------------------------------------------------------------------ */

export const listAudit = createServerFn({ method: "GET" })
  .validator(
    z.object({
      entityType: z.string().optional(),
      q: z.string().optional(),
      limit: z.number().default(150),
    })
  )
  .handler(async ({ data }) => {
    await requireUser([...STAFF]);
    const q = data.q?.trim();
    const rows = db
      .select()
      .from(auditLog)
      .where(
        and(
          data.entityType
            ? eq(auditLog.entityType, data.entityType)
            : undefined,
          q
            ? or(
                like(auditLog.entityId, `%${q}%`),
                like(auditLog.actorName, `%${q}%`)
              )
            : undefined
        )
      )
      .orderBy(desc(auditLog.createdAt), desc(auditLog.id))
      .limit(data.limit)
      .all();
    const types = db
      .selectDistinct({ t: auditLog.entityType })
      .from(auditLog)
      .all()
      .map((r) => r.t)
      .sort();
    return { rows, types };
  });
