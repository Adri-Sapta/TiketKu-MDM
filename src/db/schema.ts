import { sql } from "drizzle-orm";
import {
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

export type Json =
  | string
  | number
  | boolean
  | null
  | Json[]
  | { [key: string]: Json };
export interface JsonObject {
  [key: string]: Json;
}

const timestamps = {
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .default(sql`(unixepoch() * 1000)`),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .default(sql`(unixepoch() * 1000)`),
};

/* ------------------------------------------------------------------ */
/* Authentication (Better Auth core schema + role)                     */
/* ------------------------------------------------------------------ */

export const user = sqliteTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: integer("email_verified", { mode: "boolean" })
    .notNull()
    .default(false),
  image: text("image"),
  role: text("role").notNull().default("participant"),
  ...timestamps,
});

export const session = sqliteTable("session", {
  id: text("id").primaryKey(),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
  token: text("token").notNull().unique(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  ...timestamps,
});

export const account = sqliteTable("account", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: integer("access_token_expires_at", {
    mode: "timestamp_ms",
  }),
  refreshTokenExpiresAt: integer("refresh_token_expires_at", {
    mode: "timestamp_ms",
  }),
  scope: text("scope"),
  password: text("password"),
  ...timestamps,
});

export const verification = sqliteTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
  ...timestamps,
});

/* ------------------------------------------------------------------ */
/* Reference data (one governed store for every code list)             */
/* ------------------------------------------------------------------ */

export const refDomain = sqliteTable("ref_domain", {
  code: text("code").primaryKey(),
  name: text("name").notNull(),
  description: text("description"),
  standardSource: text("standard_source").notNull().default("Internal"),
  parentDomain: text("parent_domain"),
  isSystem: integer("is_system", { mode: "boolean" }).notNull().default(false),
});

export const refValue = sqliteTable(
  "ref_value",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    domain: text("domain")
      .notNull()
      .references(() => refDomain.code),
    code: text("code").notNull(),
    label: text("label").notNull(),
    description: text("description"),
    parentCode: text("parent_code"),
    sortOrder: integer("sort_order").notNull().default(0),
    isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("ref_value_domain_code").on(t.domain, t.code),
    index("ref_value_parent").on(t.domain, t.parentCode),
  ]
);

export const refCrosswalk = sqliteTable(
  "ref_crosswalk",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    sourceSystem: text("source_system").notNull(),
    domain: text("domain")
      .notNull()
      .references(() => refDomain.code),
    externalCode: text("external_code").notNull(),
    internalCode: text("internal_code").notNull(),
    note: text("note"),
    isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("ref_crosswalk_unique").on(
      t.sourceSystem,
      t.domain,
      t.externalCode
    ),
  ]
);

/* ------------------------------------------------------------------ */
/* Master data                                                         */
/* ------------------------------------------------------------------ */

export const mParticipant = sqliteTable(
  "m_participant",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").references(() => user.id),
    fullName: text("full_name").notNull(),
    email: text("email").notNull(),
    phone: text("phone"),
    identityTypeCode: text("identity_type_code"),
    identityNumber: text("identity_number"),
    cityCode: text("city_code"),
    /** ACTIVE = golden record candidate, MERGED = folded into another record */
    status: text("status").notNull().default("ACTIVE"),
    mergedIntoId: text("merged_into_id"),
    isVerified: integer("is_verified", { mode: "boolean" })
      .notNull()
      .default(false),
    source: text("source").notNull().default("SELF_SIGNUP"),
    ...timestamps,
  },
  (t) => [
    index("m_participant_email").on(t.email),
    index("m_participant_user").on(t.userId),
  ]
);

export const mOrganizer = sqliteTable("m_organizer", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  taxId: text("tax_id"),
  email: text("email"),
  phone: text("phone"),
  cityCode: text("city_code"),
  isVerified: integer("is_verified", { mode: "boolean" })
    .notNull()
    .default(false),
  ...timestamps,
});

/** Venue is versioned with SCD Type 2: one row per version, venue_id is the business key. */
export const mVenue = sqliteTable(
  "m_venue",
  {
    venueKey: integer("venue_key").primaryKey({ autoIncrement: true }),
    venueId: text("venue_id").notNull(),
    name: text("name").notNull(),
    address: text("address").notNull(),
    cityCode: text("city_code").notNull(),
    capacity: integer("capacity").notNull(),
    validFrom: integer("valid_from", { mode: "timestamp_ms" }).notNull(),
    validTo: integer("valid_to", { mode: "timestamp_ms" }),
    isCurrent: integer("is_current", { mode: "boolean" })
      .notNull()
      .default(true),
    changedBy: text("changed_by"),
  },
  (t) => [index("m_venue_business").on(t.venueId, t.isCurrent)]
);

export const mEvent = sqliteTable("m_event", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  categoryCode: text("category_code").notNull(),
  subcategoryCode: text("subcategory_code"),
  venueId: text("venue_id").notNull(),
  organizerId: text("organizer_id")
    .notNull()
    .references(() => mOrganizer.id),
  startsAt: integer("starts_at", { mode: "timestamp_ms" }).notNull(),
  endsAt: integer("ends_at", { mode: "timestamp_ms" }).notNull(),
  statusCode: text("status_code").notNull().default("DRAFT"),
  currencyCode: text("currency_code").notNull().default("IDR"),
  version: integer("version").notNull().default(1),
  ...timestamps,
});

/** Ticket type is versioned with SCD Type 2 so price history is never lost. */
export const mTicketType = sqliteTable(
  "m_ticket_type",
  {
    ticketTypeKey: integer("ticket_type_key").primaryKey({
      autoIncrement: true,
    }),
    ticketTypeId: text("ticket_type_id").notNull(),
    eventId: text("event_id")
      .notNull()
      .references(() => mEvent.id),
    classCode: text("class_code").notNull(),
    name: text("name").notNull(),
    price: integer("price").notNull(),
    quota: integer("quota").notNull(),
    validFrom: integer("valid_from", { mode: "timestamp_ms" }).notNull(),
    validTo: integer("valid_to", { mode: "timestamp_ms" }),
    isCurrent: integer("is_current", { mode: "boolean" })
      .notNull()
      .default(true),
    changedBy: text("changed_by"),
  },
  (t) => [index("m_ticket_type_business").on(t.ticketTypeId, t.isCurrent)]
);

export const mBankAccount = sqliteTable("m_bank_account", {
  id: text("id").primaryKey(),
  bankCode: text("bank_code").notNull(),
  accountNumber: text("account_number").notNull(),
  accountHolder: text("account_holder").notNull(),
  isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
  approvedBy: text("approved_by"),
  approvedAt: integer("approved_at", { mode: "timestamp_ms" }),
  ...timestamps,
});

/* ------------------------------------------------------------------ */
/* MDM workflow tables                                                 */
/* ------------------------------------------------------------------ */

export const mdmMatchCandidate = sqliteTable("mdm_match_candidate", {
  id: text("id").primaryKey(),
  participantAId: text("participant_a_id").notNull(),
  participantBId: text("participant_b_id").notNull(),
  score: integer("score").notNull(),
  reasons: text("reasons", { mode: "json" }).$type<string[]>().notNull(),
  status: text("status").notNull().default("OPEN"),
  resolvedBy: text("resolved_by"),
  resolvedAt: integer("resolved_at", { mode: "timestamp_ms" }),
  ...timestamps,
});

export const mdmChangeRequest = sqliteTable("mdm_change_request", {
  id: text("id").primaryKey(),
  entityType: text("entity_type").notNull(),
  entityId: text("entity_id"),
  action: text("action").notNull(),
  payload: text("payload", { mode: "json" }).$type<JsonObject>().notNull(),
  previous: text("previous", { mode: "json" }).$type<JsonObject | null>(),
  reason: text("reason"),
  status: text("status").notNull().default("SUBMITTED"),
  requestedBy: text("requested_by").notNull(),
  reviewedBy: text("reviewed_by"),
  reviewedAt: integer("reviewed_at", { mode: "timestamp_ms" }),
  reviewNote: text("review_note"),
  ...timestamps,
});

/* ------------------------------------------------------------------ */
/* Transactions                                                        */
/* ------------------------------------------------------------------ */

export const tRegistration = sqliteTable(
  "t_registration",
  {
    id: text("id").primaryKey(),
    code: text("code").notNull().unique(),
    participantId: text("participant_id")
      .notNull()
      .references(() => mParticipant.id),
    eventId: text("event_id")
      .notNull()
      .references(() => mEvent.id),
    ticketTypeKey: integer("ticket_type_key")
      .notNull()
      .references(() => mTicketType.ticketTypeKey),
    ticketTypeId: text("ticket_type_id").notNull(),
    amount: integer("amount").notNull(),
    statusCode: text("status_code").notNull().default("DRAFT"),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }),
    qrToken: text("qr_token").notNull(),
    confirmedAt: integer("confirmed_at", { mode: "timestamp_ms" }),
    ...timestamps,
  },
  (t) => [
    index("t_registration_participant").on(t.participantId),
    index("t_registration_ticket").on(t.ticketTypeId, t.statusCode),
  ]
);

export const tPayment = sqliteTable("t_payment", {
  id: text("id").primaryKey(),
  registrationId: text("registration_id")
    .notNull()
    .references(() => tRegistration.id),
  methodCode: text("method_code").notNull(),
  amount: integer("amount").notNull(),
  statusCode: text("status_code").notNull().default("PENDING"),
  bankAccountId: text("bank_account_id"),
  payerName: text("payer_name"),
  proofFile: text("proof_file"),
  vaNumber: text("va_number"),
  externalRef: text("external_ref"),
  externalStatus: text("external_status"),
  rejectionReasonCode: text("rejection_reason_code"),
  reviewedBy: text("reviewed_by"),
  reviewedAt: integer("reviewed_at", { mode: "timestamp_ms" }),
  ...timestamps,
});

export const tCheckin = sqliteTable("t_checkin", {
  id: text("id").primaryKey(),
  registrationId: text("registration_id")
    .notNull()
    .unique()
    .references(() => tRegistration.id),
  checkedInAt: integer("checked_in_at", { mode: "timestamp_ms" }).notNull(),
  checkedInBy: text("checked_in_by").notNull(),
  method: text("method").notNull().default("SCAN"),
});

export const auditLog = sqliteTable(
  "audit_log",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id").notNull(),
    action: text("action").notNull(),
    actorId: text("actor_id"),
    actorName: text("actor_name").notNull(),
    oldValue: text("old_value", { mode: "json" }).$type<Json>(),
    newValue: text("new_value", { mode: "json" }).$type<Json>(),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .default(sql`(unixepoch() * 1000)`),
  },
  (t) => [index("audit_entity").on(t.entityType, t.entityId)]
);
