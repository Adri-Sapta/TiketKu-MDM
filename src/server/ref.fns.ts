import { createServerFn } from "@tanstack/react-start";
import { and, asc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  mEvent,
  mParticipant,
  mVenue,
  refCrosswalk,
  refDomain,
  refValue,
  tPayment,
  tRegistration,
} from "@/db/schema";
import { requireUser, writeAudit } from "./core";

const STAFF = ["admin", "steward"] as const;
const BOM_RE = /^\uFEFF/u;
const CODE_RE = /^[A-Z0-9_]{1,32}$/u;

export const listDomains = createServerFn({ method: "GET" }).handler(
  async () => {
    await requireUser([...STAFF]);
    const domains = db
      .select()
      .from(refDomain)
      .orderBy(asc(refDomain.name))
      .all();
    const counts = db
      .select({
        domain: refValue.domain,
        total: sql<number>`count(*)`,
        active: sql<number>`sum(case when ${refValue.isActive} then 1 else 0 end)`,
      })
      .from(refValue)
      .groupBy(refValue.domain)
      .all();
    const mappings = db
      .select({ domain: refCrosswalk.domain, c: sql<number>`count(*)` })
      .from(refCrosswalk)
      .groupBy(refCrosswalk.domain)
      .all();
    return domains.map((d) => {
      const c = counts.find((x) => x.domain === d.code);
      return {
        ...d,
        total: Number(c?.total ?? 0),
        active: Number(c?.active ?? 0),
        mappings: Number(mappings.find((m) => m.domain === d.code)?.c ?? 0),
      };
    });
  }
);

/** How often a code is referenced by master and transaction data. */
const usageOf = (domain: string): Map<string, number> => {
  const count = (rows: { code: string | null; c: number }[]) =>
    new Map(
      rows.filter((r) => r.code).map((r) => [r.code as string, Number(r.c)])
    );
  const c = sql<number>`count(*)`;
  switch (domain) {
    case "CITY":
      return count([
        ...db
          .select({ code: mParticipant.cityCode, c })
          .from(mParticipant)
          .groupBy(mParticipant.cityCode)
          .all(),
        ...db
          .select({ code: mVenue.cityCode, c })
          .from(mVenue)
          .groupBy(mVenue.cityCode)
          .all(),
      ]);
    case "EVENT_CATEGORY":
      return count(
        db
          .select({ code: mEvent.categoryCode, c })
          .from(mEvent)
          .groupBy(mEvent.categoryCode)
          .all()
      );
    case "EVENT_SUBCATEGORY":
      return count(
        db
          .select({ code: mEvent.subcategoryCode, c })
          .from(mEvent)
          .groupBy(mEvent.subcategoryCode)
          .all()
      );
    case "IDENTITY_TYPE":
      return count(
        db
          .select({ code: mParticipant.identityTypeCode, c })
          .from(mParticipant)
          .groupBy(mParticipant.identityTypeCode)
          .all()
      );
    case "PAYMENT_METHOD":
      return count(
        db
          .select({ code: tPayment.methodCode, c })
          .from(tPayment)
          .groupBy(tPayment.methodCode)
          .all()
      );
    case "PAYMENT_STATUS":
      return count(
        db
          .select({ code: tPayment.statusCode, c })
          .from(tPayment)
          .groupBy(tPayment.statusCode)
          .all()
      );
    case "REGISTRATION_STATUS":
      return count(
        db
          .select({ code: tRegistration.statusCode, c })
          .from(tRegistration)
          .groupBy(tRegistration.statusCode)
          .all()
      );
    case "REJECTION_REASON":
      return count(
        db
          .select({ code: tPayment.rejectionReasonCode, c })
          .from(tPayment)
          .groupBy(tPayment.rejectionReasonCode)
          .all()
      );
    default:
      return new Map();
  }
};

export const getDomain = createServerFn({ method: "GET" })
  .validator(z.object({ code: z.string() }))
  .handler(async ({ data }) => {
    await requireUser([...STAFF]);
    const domain = db
      .select()
      .from(refDomain)
      .where(eq(refDomain.code, data.code))
      .get();
    if (!domain) {
      throw new Error("Reference domain not found.");
    }
    const usage = usageOf(domain.code);
    const values = db
      .select()
      .from(refValue)
      .where(eq(refValue.domain, domain.code))
      .orderBy(asc(refValue.sortOrder), asc(refValue.code))
      .all()
      .map((v) => ({ ...v, usage: usage.get(v.code) ?? 0 }));
    const parents = domain.parentDomain
      ? db
          .select()
          .from(refValue)
          .where(eq(refValue.domain, domain.parentDomain))
          .orderBy(asc(refValue.sortOrder))
          .all()
      : [];
    const crosswalks = db
      .select()
      .from(refCrosswalk)
      .where(eq(refCrosswalk.domain, domain.code))
      .orderBy(asc(refCrosswalk.sourceSystem), asc(refCrosswalk.externalCode))
      .all();
    const children = db
      .select()
      .from(refDomain)
      .where(eq(refDomain.parentDomain, domain.code))
      .all();
    return { domain, values, parents, crosswalks, children };
  });

export const saveRefValue = createServerFn({ method: "POST" })
  .validator(
    z.object({
      domain: z.string(),
      id: z.number().optional(),
      code: z.string(),
      label: z.string(),
      description: z.string().optional(),
      parentCode: z.string().optional(),
      sortOrder: z.coerce.number().default(0),
    })
  )
  .handler(async ({ data }) => {
    const user = await requireUser(["steward"]);
    const domain = db
      .select()
      .from(refDomain)
      .where(eq(refDomain.code, data.domain))
      .get();
    if (!domain) {
      throw new Error("Reference domain not found.");
    }
    const errors: Record<string, string> = {};
    const code = data.code.trim().toUpperCase();
    if (!(data.id || CODE_RE.test(code))) {
      errors.code = "Use 1–32 capital letters, digits or underscores.";
    }
    if (data.label.trim().length < 2) {
      errors.label = "Label needs at least 2 characters.";
    }
    if (domain.parentDomain) {
      const parent = db
        .select()
        .from(refValue)
        .where(
          and(
            eq(refValue.domain, domain.parentDomain),
            eq(refValue.code, data.parentCode ?? "")
          )
        )
        .get();
      if (!parent) {
        errors.parentCode = "Choose the parent value.";
      }
    }
    if (!data.id) {
      const dup = db
        .select()
        .from(refValue)
        .where(and(eq(refValue.domain, domain.code), eq(refValue.code, code)))
        .get();
      if (dup) {
        errors.code =
          "This code already exists. Codes are permanent; reactivate it instead.";
      }
    }
    if (Object.keys(errors).length) {
      return { ok: false as const, errors };
    }
    const actor = { id: user.id, name: user.name };
    const values = {
      label: data.label.trim(),
      description: data.description?.trim() || null,
      parentCode: domain.parentDomain ? (data.parentCode ?? null) : null,
      sortOrder: data.sortOrder,
    };
    if (data.id) {
      const before = db
        .select()
        .from(refValue)
        .where(eq(refValue.id, data.id))
        .get();
      if (!before) {
        throw new Error("Value not found.");
      }
      db.update(refValue)
        .set({ ...values, updatedAt: new Date() })
        .where(eq(refValue.id, data.id))
        .run();
      writeAudit(db, {
        entityType: "ref_value",
        entityId: `${domain.code}/${before.code}`,
        action: "UPDATE",
        actor,
        oldValue: {
          label: before.label,
          parentCode: before.parentCode,
          sortOrder: before.sortOrder,
        },
        newValue: values,
      });
    } else {
      db.insert(refValue)
        .values({ domain: domain.code, code, ...values })
        .run();
      writeAudit(db, {
        entityType: "ref_value",
        entityId: `${domain.code}/${code}`,
        action: "CREATE",
        actor,
        newValue: { code, ...values },
      });
    }
    return { ok: true as const };
  });

/** Values are never deleted, only deactivated, so history stays valid. */
export const setRefValueActive = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.number(), isActive: z.boolean() }))
  .handler(async ({ data }) => {
    const user = await requireUser(["steward"]);
    const value = db
      .select()
      .from(refValue)
      .where(eq(refValue.id, data.id))
      .get();
    if (!value) {
      throw new Error("Value not found.");
    }
    const domain = db
      .select()
      .from(refDomain)
      .where(eq(refDomain.code, value.domain))
      .get();
    if (domain?.isSystem && !data.isActive) {
      throw new Error(
        "Workflow statuses drive the state machine and cannot be deactivated."
      );
    }
    if (!data.isActive && domain) {
      const activeChildren = db
        .select()
        .from(refDomain)
        .where(eq(refDomain.parentDomain, domain.code))
        .all()
        .flatMap((child) =>
          db
            .select()
            .from(refValue)
            .where(
              and(
                eq(refValue.domain, child.code),
                eq(refValue.parentCode, value.code),
                eq(refValue.isActive, true)
              )
            )
            .all()
        );
      if (activeChildren.length) {
        throw new Error(
          `Deactivate its ${activeChildren.length} active child values first.`
        );
      }
    }
    db.update(refValue)
      .set({ isActive: data.isActive, updatedAt: new Date() })
      .where(eq(refValue.id, data.id))
      .run();
    writeAudit(db, {
      entityType: "ref_value",
      entityId: `${value.domain}/${value.code}`,
      action: data.isActive ? "ACTIVATE" : "DEACTIVATE",
      actor: { id: user.id, name: user.name },
      oldValue: { isActive: value.isActive },
      newValue: { isActive: data.isActive },
    });
    return { ok: true };
  });

export const saveCrosswalk = createServerFn({ method: "POST" })
  .validator(
    z.object({
      domain: z.string(),
      sourceSystem: z.string(),
      externalCode: z.string(),
      internalCode: z.string(),
      note: z.string().optional(),
    })
  )
  .handler(async ({ data }) => {
    const user = await requireUser(["steward"]);
    const errors: Record<string, string> = {};
    const source = data.sourceSystem.trim().toUpperCase();
    if (!CODE_RE.test(source)) {
      errors.sourceSystem = "Use capital letters, digits or underscores.";
    }
    if (!data.externalCode.trim()) {
      errors.externalCode = "Enter the external code.";
    }
    const target = db
      .select()
      .from(refValue)
      .where(
        and(
          eq(refValue.domain, data.domain),
          eq(refValue.code, data.internalCode)
        )
      )
      .get();
    if (!target) {
      errors.internalCode = "Choose an internal code.";
    }
    const dup = db
      .select()
      .from(refCrosswalk)
      .where(
        and(
          eq(refCrosswalk.sourceSystem, source),
          eq(refCrosswalk.domain, data.domain),
          eq(refCrosswalk.externalCode, data.externalCode.trim())
        )
      )
      .get();
    if (dup) {
      errors.externalCode = `Already mapped to ${dup.internalCode}.`;
    }
    if (Object.keys(errors).length) {
      return { ok: false as const, errors };
    }
    const values = {
      sourceSystem: source,
      domain: data.domain,
      externalCode: data.externalCode.trim(),
      internalCode: data.internalCode,
      note: data.note?.trim() || null,
    };
    db.insert(refCrosswalk).values(values).run();
    writeAudit(db, {
      entityType: "crosswalk",
      entityId: `${source}/${data.domain}/${values.externalCode}`,
      action: "CREATE",
      actor: { id: user.id, name: user.name },
      newValue: values,
    });
    return { ok: true as const };
  });

export const setCrosswalkActive = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.number(), isActive: z.boolean() }))
  .handler(async ({ data }) => {
    const user = await requireUser(["steward"]);
    const row = db
      .select()
      .from(refCrosswalk)
      .where(eq(refCrosswalk.id, data.id))
      .get();
    if (!row) {
      throw new Error("Mapping not found.");
    }
    db.update(refCrosswalk)
      .set({ isActive: data.isActive, updatedAt: new Date() })
      .where(eq(refCrosswalk.id, data.id))
      .run();
    writeAudit(db, {
      entityType: "crosswalk",
      entityId: `${row.sourceSystem}/${row.domain}/${row.externalCode}`,
      action: data.isActive ? "ACTIVATE" : "DEACTIVATE",
      actor: { id: user.id, name: user.name },
      oldValue: { isActive: row.isActive },
      newValue: { isActive: data.isActive },
    });
    return { ok: true };
  });

/* ------------------------------------------------------------------ */
/* CSV import                                                          */
/* ------------------------------------------------------------------ */

/** Minimal RFC 4180 parser: quoted fields, escaped quotes, CRLF. */
// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: a character-level state machine reads best as one loop
const parseCsv = (text: string): string[][] => {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const input = text.replace(BOM_RE, "");
  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    if (quoted) {
      if (ch === '"' && input[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        quoted = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === "," || ch === ";") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && input[i + 1] === "\n") {
        i += 1;
      }
      row.push(cell);
      if (row.some((c) => c.trim())) {
        rows.push(row);
      }
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }
  row.push(cell);
  if (row.some((c) => c.trim())) {
    rows.push(row);
  }
  return rows;
};

export interface ImportRow {
  action: "insert" | "update" | "unchanged" | "error";
  code: string;
  label: string;
  line: number;
  message?: string;
  parentCode: string | null;
}

/** Decide what importing one CSV row would do. */
const classifyRow = (input: {
  line: number;
  code: string;
  label: string;
  parentCode: string | null;
  needsParent: boolean;
  parents: Set<string>;
  existing: Map<string, { label: string; parentCode: string | null }>;
  seen: Set<string>;
}): ImportRow => {
  const { line, code, label, parentCode } = input;
  const base = { line, code, label, parentCode };
  if (!CODE_RE.test(code)) {
    return { ...base, action: "error", message: "Invalid code." };
  }
  if (input.seen.has(code)) {
    return { ...base, action: "error", message: "Duplicate code in file." };
  }
  input.seen.add(code);
  if (label.length < 2) {
    return { ...base, action: "error", message: "Missing label." };
  }
  if (input.needsParent && !(parentCode && input.parents.has(parentCode))) {
    return {
      ...base,
      action: "error",
      message: `Unknown parent "${parentCode ?? ""}".`,
    };
  }
  const current = input.existing.get(code);
  if (!current) {
    return { ...base, action: "insert" };
  }
  if (current.label === label && (current.parentCode ?? null) === parentCode) {
    return { ...base, action: "unchanged" };
  }
  return { ...base, action: "update", message: `Was "${current.label}"` };
};

/**
 * Import a code list from a standard source (e.g. Kemendagri region codes,
 * Bank Indonesia bank codes). Columns: code,label[,parent_code][,description].
 * Run with commit=false for a preview, then commit=true to apply.
 */
export const importRefCsv = createServerFn({ method: "POST" })
  .validator(
    z.object({
      domain: z.string(),
      csv: z.string().max(500_000),
      commit: z.boolean(),
    })
  )
  .handler(async ({ data }) => {
    const user = await requireUser(["steward"]);
    const domain = db
      .select()
      .from(refDomain)
      .where(eq(refDomain.code, data.domain))
      .get();
    if (!domain) {
      throw new Error("Reference domain not found.");
    }
    const rows = parseCsv(data.csv);
    if (!rows.length) {
      throw new Error("The file is empty.");
    }
    const header = rows[0].map((h) => h.trim().toLowerCase());
    const col = (name: string) => header.indexOf(name);
    const iCode = col("code");
    const iLabel = col("label");
    const iParent = col("parent_code");
    const iDesc = col("description");
    if (iCode < 0 || iLabel < 0) {
      throw new Error(
        'The first row must be a header with at least "code" and "label".'
      );
    }
    if (domain.parentDomain && iParent < 0) {
      throw new Error(`${domain.name} values need a "parent_code" column.`);
    }
    const existing = new Map(
      db
        .select()
        .from(refValue)
        .where(eq(refValue.domain, domain.code))
        .all()
        .map((v) => [v.code, v])
    );
    const parents = new Set(
      domain.parentDomain
        ? db
            .select()
            .from(refValue)
            .where(eq(refValue.domain, domain.parentDomain))
            .all()
            .map((v) => v.code)
        : []
    );
    const seen = new Set<string>();
    const preview: ImportRow[] = rows.slice(1).map((cells, index) =>
      classifyRow({
        line: index + 2,
        code: (cells[iCode] ?? "").trim().toUpperCase(),
        label: (cells[iLabel] ?? "").trim(),
        parentCode:
          iParent >= 0
            ? (cells[iParent] ?? "").trim().toUpperCase() || null
            : null,
        needsParent: Boolean(domain.parentDomain),
        parents,
        existing,
        seen,
      })
    );
    const summary = {
      insert: preview.filter((r) => r.action === "insert").length,
      update: preview.filter((r) => r.action === "update").length,
      unchanged: preview.filter((r) => r.action === "unchanged").length,
      error: preview.filter((r) => r.action === "error").length,
    };
    if (!data.commit) {
      return { committed: false, summary, preview };
    }
    const now = new Date();
    const descriptions = new Map(
      rows
        .slice(1)
        .map((cells) => [
          (cells[iCode] ?? "").trim().toUpperCase(),
          iDesc >= 0 ? (cells[iDesc] ?? "").trim() || null : null,
        ])
    );
    db.transaction((tx) => {
      let order = existing.size;
      for (const r of preview) {
        if (r.action === "insert") {
          order += 1;
          tx.insert(refValue)
            .values({
              domain: domain.code,
              code: r.code,
              label: r.label,
              parentCode: r.parentCode,
              description: descriptions.get(r.code) ?? null,
              sortOrder: order,
            })
            .run();
        } else if (r.action === "update") {
          tx.update(refValue)
            .set({ label: r.label, parentCode: r.parentCode, updatedAt: now })
            .where(
              and(eq(refValue.domain, domain.code), eq(refValue.code, r.code))
            )
            .run();
        }
      }
      writeAudit(tx, {
        entityType: "ref_domain",
        entityId: domain.code,
        action: "IMPORT",
        actor: { id: user.id, name: user.name },
        newValue: summary,
      });
    });
    return { committed: true, summary, preview };
  });
