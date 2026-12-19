import { createServerFn } from "@tanstack/react-start";
import { and, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { mParticipant, refValue } from "@/db/schema";
import {
  checkParticipant,
  normalizeEmail,
  normalizeIdentity,
  normalizeName,
  normalizePhone,
} from "@/lib/dq";
import { newId } from "@/lib/ids";
import { getParticipantForUser, requireUser, writeAudit } from "./core";
import { scanDuplicates } from "./mdm-core";

export const getMyProfile = createServerFn({ method: "GET" }).handler(
  async () => {
    const user = await requireUser(["participant"]);
    const participant = getParticipantForUser(user.id);
    return { user, participant };
  }
);

const profileSchema = z.object({
  fullName: z.string(),
  phone: z.string(),
  identityTypeCode: z.string(),
  identityNumber: z.string(),
  cityCode: z.string(),
});

const isActiveRef = (domain: string, code: string) =>
  Boolean(
    db
      .select()
      .from(refValue)
      .where(
        and(
          eq(refValue.domain, domain),
          eq(refValue.code, code),
          eq(refValue.isActive, true)
        )
      )
      .get()
  );

/**
 * Participant onboarding: validate data quality, check for duplicates,
 * then save to the participant master. Returns field errors instead of
 * throwing so the form can show them inline.
 */
export const saveMyProfile = createServerFn({ method: "POST" })
  .validator(profileSchema)
  .handler(async ({ data }) => {
    const user = await requireUser(["participant"]);
    const record = {
      fullName: normalizeName(data.fullName),
      email: normalizeEmail(user.email),
      phone: normalizePhone(data.phone),
      identityTypeCode: data.identityTypeCode || null,
      identityNumber: data.identityNumber
        ? normalizeIdentity(data.identityNumber)
        : null,
      cityCode: data.cityCode || null,
    };

    const errors: Record<string, string> = {};
    for (const issue of checkParticipant(record)) {
      errors[issue.field] ??= issue.message;
    }
    if (
      record.identityTypeCode &&
      !isActiveRef("IDENTITY_TYPE", record.identityTypeCode)
    ) {
      errors.identityTypeCode = "Choose an identity type from the list.";
    }
    if (record.cityCode && !isActiveRef("CITY", record.cityCode)) {
      errors.cityCode = "Choose a city from the list.";
    }

    const existing = getParticipantForUser(user.id);

    // Hard rule: an identity number may belong to one self-registered account.
    if (record.identityNumber && !errors.identityNumber) {
      const clash = db
        .select()
        .from(mParticipant)
        .where(
          and(
            eq(mParticipant.identityNumber, record.identityNumber),
            eq(mParticipant.status, "ACTIVE"),
            ne(mParticipant.id, existing?.id ?? "")
          )
        )
        .all()
        .find((p) => p.userId && p.userId !== user.id);
      if (clash) {
        errors.identityNumber =
          "This identity number is already registered to another account.";
      }
    }

    if (Object.keys(errors).length) {
      return { ok: false as const, errors };
    }

    const actor = { id: user.id, name: user.name };
    let participantId: string;
    if (existing) {
      participantId = existing.id;
      db.update(mParticipant)
        .set({ ...record, updatedAt: new Date() })
        .where(eq(mParticipant.id, existing.id))
        .run();
      writeAudit(db, {
        entityType: "participant",
        entityId: existing.id,
        action: "UPDATE",
        actor,
        oldValue: {
          fullName: existing.fullName,
          phone: existing.phone,
          identityTypeCode: existing.identityTypeCode,
          identityNumber: existing.identityNumber,
          cityCode: existing.cityCode,
        },
        newValue: record,
      });
    } else {
      participantId = newId();
      db.insert(mParticipant)
        .values({ id: participantId, userId: user.id, ...record })
        .run();
      writeAudit(db, {
        entityType: "participant",
        entityId: participantId,
        action: "CREATE",
        actor,
        newValue: record,
      });
    }
    const possibleDuplicates = scanDuplicates(participantId);
    return { ok: true as const, possibleDuplicates };
  });
