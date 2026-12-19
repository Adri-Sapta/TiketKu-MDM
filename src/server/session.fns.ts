import { createServerFn } from "@tanstack/react-start";
import { asc } from "drizzle-orm";
import { db } from "@/db";
import { refDomain, refValue } from "@/db/schema";
import { getParticipantForUser, getSessionUser } from "./core";

/** Who is signed in, plus whether their participant profile exists. */
export const getViewer = createServerFn({ method: "GET" }).handler(async () => {
  const user = await getSessionUser();
  if (!user) {
    return null;
  }
  const participant =
    user.role === "participant" ? getParticipantForUser(user.id) : null;
  return {
    ...user,
    participantId: participant?.id ?? null,
    hasProfile: Boolean(participant),
  };
});

export type Viewer = NonNullable<Awaited<ReturnType<typeof getViewer>>>;

export interface RefOption {
  code: string;
  isActive: boolean;
  label: string;
  parentCode: string | null;
}

/**
 * Every reference value, active or not. Dropdowns show only active values;
 * labels for historical records still resolve because inactive values stay.
 */
export const getRefCatalog = createServerFn({ method: "GET" }).handler(() => {
  const values = db
    .select()
    .from(refValue)
    .orderBy(asc(refValue.domain), asc(refValue.sortOrder), asc(refValue.label))
    .all();
  const domains = db.select().from(refDomain).all();
  const catalog: Record<string, RefOption[]> = {};
  for (const d of domains) {
    catalog[d.code] = [];
  }
  for (const v of values) {
    catalog[v.domain]?.push({
      code: v.code,
      label: v.label,
      parentCode: v.parentCode,
      isActive: v.isActive,
    });
  }
  return catalog;
});

export type RefCatalog = Awaited<ReturnType<typeof getRefCatalog>>;
