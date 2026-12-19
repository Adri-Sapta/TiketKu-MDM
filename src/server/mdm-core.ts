import { and, eq, or } from "drizzle-orm";
import { db } from "@/db";
import { mdmMatchCandidate, mParticipant } from "@/db/schema";
import { newId } from "@/lib/ids";
import { MATCH_THRESHOLD, scorePair } from "@/lib/matching";

const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

/**
 * Compare active participants pairwise and store new match candidates.
 * Pairs that were already merged or dismissed are not raised again.
 * When `onlyId` is given, only pairs involving that participant are checked.
 */
export const scanDuplicates = (onlyId?: string) => {
  const active = db
    .select()
    .from(mParticipant)
    .where(eq(mParticipant.status, "ACTIVE"))
    .all();
  const known = new Set(
    db
      .select()
      .from(mdmMatchCandidate)
      .all()
      .map((c) => pairKey(c.participantAId, c.participantBId))
  );
  let created = 0;
  for (let i = 0; i < active.length; i += 1) {
    for (let j = i + 1; j < active.length; j += 1) {
      const a = active[i];
      const b = active[j];
      if (onlyId && a.id !== onlyId && b.id !== onlyId) {
        continue;
      }
      if (known.has(pairKey(a.id, b.id))) {
        continue;
      }
      const { score, reasons } = scorePair(a, b);
      if (score >= MATCH_THRESHOLD) {
        db.insert(mdmMatchCandidate)
          .values({
            id: newId(),
            participantAId: a.id,
            participantBId: b.id,
            score,
            reasons,
          })
          .run();
        known.add(pairKey(a.id, b.id));
        created += 1;
      }
    }
  }
  return created;
};

export const closeCandidatesFor = (participantId: string, by: string) => {
  db.update(mdmMatchCandidate)
    .set({ status: "MERGED", resolvedBy: by, resolvedAt: new Date() })
    .where(
      and(
        eq(mdmMatchCandidate.status, "OPEN"),
        or(
          eq(mdmMatchCandidate.participantAId, participantId),
          eq(mdmMatchCandidate.participantBId, participantId)
        )
      )
    )
    .run();
};
