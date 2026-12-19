/**
 * Seeds TiketKu with reference data, master data (including deliberate
 * duplicates and data quality issues), transactions and demo accounts.
 * Run with: npm run db:seed  (it wipes the existing data first)
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { hashPassword } from "better-auth/crypto";
import { sql } from "drizzle-orm";
import { db } from "../src/db";
import {
  account,
  auditLog,
  mBankAccount,
  mdmChangeRequest,
  mdmMatchCandidate,
  mEvent,
  mOrganizer,
  mParticipant,
  mTicketType,
  mVenue,
  refCrosswalk,
  refDomain,
  refValue,
  session,
  tCheckin,
  tPayment,
  tRegistration,
  user,
  verification,
} from "../src/db/schema";
import { CROSSWALKS, REF_DOMAINS } from "../src/db/seed-data";
import { newId, newQrToken, newRegistrationCode } from "../src/lib/ids";
import { scanDuplicates } from "../src/server/mdm-core";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const now = Date.now();
const at = (offsetMs: number) => new Date(now + offsetMs);
/** A date N days from today at a given Jakarta hour (UTC+7). */
const day = (offsetDays: number, hourWib = 9) => {
  const d = new Date(now + offsetDays * DAY);
  d.setUTCHours(hourWib - 7, 0, 0, 0);
  return d;
};

export const DEMO_PASSWORD = "TiketKu#2026";

const wipe = () => {
  for (const table of [
    tCheckin,
    tPayment,
    tRegistration,
    mTicketType,
    mEvent,
    mVenue,
    mOrganizer,
    mBankAccount,
    mdmMatchCandidate,
    mdmChangeRequest,
    mParticipant,
    auditLog,
    refCrosswalk,
    refValue,
    refDomain,
    session,
    account,
    verification,
    user,
  ]) {
    // biome-ignore lint/suspicious/noDrizzleDeleteWithoutWhere: the seed intentionally empties every table first
    db.delete(table).run();
  }
  db.run(sql`DELETE FROM sqlite_sequence`);
};

const seedReference = () => {
  for (const domain of REF_DOMAINS) {
    db.insert(refDomain)
      .values({
        code: domain.code,
        name: domain.name,
        description: domain.description,
        standardSource: domain.standardSource,
        parentDomain: domain.parentDomain ?? null,
        isSystem: domain.isSystem ?? false,
      })
      .run();
    domain.values.forEach(([code, label, parent], index) => {
      db.insert(refValue)
        .values({
          domain: domain.code,
          code,
          label,
          parentCode: parent ?? null,
          sortOrder: index + 1,
        })
        .run();
    });
  }
  // One deactivated value shows how history stays valid without deleting.
  db.insert(refValue)
    .values({
      domain: "PAYMENT_METHOD",
      code: "CASH_ON_SITE",
      label: "Cash on site",
      description: "Retired in favour of cashless payments.",
      sortOrder: 99,
      isActive: false,
    })
    .run();
  for (const [
    sourceSystem,
    domain,
    externalCode,
    internalCode,
    note,
  ] of CROSSWALKS) {
    db.insert(refCrosswalk)
      .values({ sourceSystem, domain, externalCode, internalCode, note })
      .run();
  }
};

const createUser = async (name: string, email: string, role: string) => {
  const id = newId();
  db.insert(user).values({ id, name, email, role, emailVerified: true }).run();
  db.insert(account)
    .values({
      id: newId(),
      accountId: id,
      providerId: "credential",
      userId: id,
      password: await hashPassword(DEMO_PASSWORD),
    })
    .run();
  return id;
};

// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: a linear seed script; splitting it would only scatter the demo data
const main = async () => {
  wipe();
  seedReference();

  const adminId = await createUser(
    "Andi Pratama",
    "admin@tiketku.test",
    "admin"
  );
  const stewardId = await createUser(
    "Dewi Lestari",
    "steward@tiketku.test",
    "steward"
  );
  const participantUserId = await createUser(
    "Rina Wijaya",
    "participant@tiketku.test",
    "participant"
  );
  const admin = { id: adminId, name: "Andi Pratama" };
  const steward = { id: stewardId, name: "Dewi Lestari" };

  /* ---------------- Organizers ---------------- */
  const organizers = [
    [
      "org-nusa",
      "Nusa Creative Collective",
      "012345678901000",
      "hello@nusacreative.id",
      "+6281211110001",
      "3171",
      true,
    ],
    [
      "org-data",
      "Komunitas Data Indonesia",
      "098765432109000",
      "halo@datakomunitas.id",
      "+6281211110002",
      "3273",
      true,
    ],
    [
      "org-lari",
      "Lari Bareng Nusantara",
      "1122334455667",
      "info@laribareng.id",
      "+6281211110003",
      "3578",
      false,
    ],
    [
      "org-jazz",
      "Sunset Jazz Society",
      "556677889900112",
      "tickets@sunsetjazz.id",
      "+6281211110004",
      "5171",
      true,
    ],
  ] as const;
  for (const [
    id,
    name,
    taxId,
    email,
    phone,
    cityCode,
    isVerified,
  ] of organizers) {
    db.insert(mOrganizer)
      .values({ id, name, taxId, email, phone, cityCode, isVerified })
      .run();
  }

  /* ---------------- Venues (SCD Type 2) ---------------- */
  const venues = [
    [
      "ven-jcc",
      "Jakarta Convention Center, Hall B",
      "Jl. Gatot Subroto No.1, Senayan",
      "3173",
      1200,
    ],
    ["ven-sabuga", "Sasana Budaya Ganesha", "Jl. Tamansari No.73", "3273", 600],
    ["ven-cowork", "Ruang Kerja Kemang", "Jl. Kemang Raya No.12", "3171", 80],
    ["ven-gbk", "GBK Running Track", "Jl. Pintu Satu Senayan", "3173", 3000],
    [
      "ven-garuda",
      "Garuda Wisnu Kencana Amphitheatre",
      "Jl. Raya Uluwatu, Ungasan",
      "5103",
      900,
    ],
  ] as const;
  for (const [venueId, name, address, cityCode, capacity] of venues) {
    db.insert(mVenue)
      .values({
        venueId,
        name,
        address,
        cityCode,
        capacity,
        validFrom: at(-90 * DAY),
        changedBy: "Andi Pratama",
      })
      .run();
  }
  // History: the coworking space expanded, so its capacity has two versions.
  db.run(
    sql`UPDATE m_venue SET valid_from = ${at(-120 * DAY).getTime()}, valid_to = ${at(-20 * DAY).getTime()}, is_current = 0, capacity = 50 WHERE venue_id = 'ven-cowork'`
  );
  db.insert(mVenue)
    .values({
      venueId: "ven-cowork",
      name: "Ruang Kerja Kemang",
      address: "Jl. Kemang Raya No.12, Lantai 2",
      cityCode: "3171",
      capacity: 80,
      validFrom: at(-20 * DAY),
      changedBy: "Dewi Lestari",
    })
    .run();

  /* ---------------- Events ---------------- */
  const events = [
    {
      id: "evt-devsummit",
      name: "Jakarta Developer Summit 2027",
      description:
        "A full day of talks on web platforms, AI tooling and shipping reliable software, with speakers from Indonesian product teams.",
      categoryCode: "SEMINAR",
      subcategoryCode: "TECH_TALK",
      venueId: "ven-jcc",
      organizerId: "org-nusa",
      startsAt: day(21, 9),
      endsAt: day(21, 17),
      statusCode: "PUBLISHED",
    },
    {
      id: "evt-datacamp",
      name: "Data Quality Bootcamp",
      description:
        "Hands-on workshop on master data management, deduplication and building data quality dashboards.",
      categoryCode: "WORKSHOP",
      subcategoryCode: "DATA_CLASS",
      venueId: "ven-cowork",
      organizerId: "org-data",
      startsAt: day(9, 13),
      endsAt: day(9, 17),
      statusCode: "PUBLISHED",
    },
    {
      id: "evt-sunsetjazz",
      name: "Sunset Jazz at the Cliff",
      description:
        "An open-air evening of Indonesian jazz as the sun sets over the Bukit peninsula.",
      categoryCode: "CONCERT",
      subcategoryCode: "JAZZ",
      venueId: "ven-garuda",
      organizerId: "org-jazz",
      startsAt: day(35, 17),
      endsAt: day(35, 22),
      statusCode: "PUBLISHED",
    },
    {
      id: "evt-run10k",
      name: "Senayan Night Run 10K",
      description:
        "A flat 10K loop around Senayan with timing chips, hydration points and a finisher medal.",
      categoryCode: "SPORTS",
      subcategoryCode: "RUNNING",
      venueId: "ven-gbk",
      organizerId: "org-lari",
      startsAt: day(0, 19),
      endsAt: day(0, 22),
      statusCode: "PUBLISHED",
    },
    {
      id: "evt-designclass",
      name: "Design Systems in Practice",
      description:
        "A small-group class on tokens, components and documentation for product teams.",
      categoryCode: "WORKSHOP",
      subcategoryCode: "DESIGN_CLASS",
      venueId: "ven-sabuga",
      organizerId: "org-nusa",
      startsAt: day(14, 10),
      endsAt: day(14, 16),
      statusCode: "PUBLISHED",
    },
    {
      id: "evt-bizforum",
      name: "Founders Forum Bandung",
      description:
        "Panel sessions for early-stage founders. Still being planned.",
      categoryCode: "SEMINAR",
      subcategoryCode: "BUSINESS_TALK",
      venueId: "ven-sabuga",
      organizerId: "org-nusa",
      startsAt: day(60, 9),
      endsAt: day(60, 15),
      statusCode: "DRAFT",
    },
  ];
  for (const e of events) {
    db.insert(mEvent)
      .values({ ...e, currencyCode: "IDR" })
      .run();
  }

  /* ---------------- Ticket types (SCD Type 2) ---------------- */
  const ticketTypes: [string, string, string, string, number, number][] = [
    ["tt-dev-eb", "evt-devsummit", "EARLY_BIRD", "Early bird", 150_000, 200],
    ["tt-dev-reg", "evt-devsummit", "REGULAR", "Regular", 250_000, 700],
    ["tt-dev-vip", "evt-devsummit", "VIP", "VIP with workshop", 750_000, 100],
    ["tt-data-reg", "evt-datacamp", "REGULAR", "Bootcamp seat", 350_000, 30],
    ["tt-jazz-reg", "evt-sunsetjazz", "REGULAR", "Festival", 450_000, 600],
    [
      "tt-jazz-vip",
      "evt-sunsetjazz",
      "VIP",
      "Cliffside lounge",
      1_500_000,
      120,
    ],
    ["tt-run-reg", "evt-run10k", "REGULAR", "10K runner", 225_000, 1500],
    ["tt-design-reg", "evt-designclass", "REGULAR", "Class seat", 400_000, 3],
    ["tt-biz-reg", "evt-bizforum", "REGULAR", "Forum pass", 100_000, 300],
  ];
  const ticketKey = new Map<string, number>();
  for (const [
    ticketTypeId,
    eventId,
    classCode,
    name,
    price,
    quota,
  ] of ticketTypes) {
    const row = db
      .insert(mTicketType)
      .values({
        ticketTypeId,
        eventId,
        classCode,
        name,
        price,
        quota,
        validFrom: at(-60 * DAY),
        changedBy: "Andi Pratama",
      })
      .returning()
      .get();
    ticketKey.set(ticketTypeId, row.ticketTypeKey);
  }
  // Price history: the bootcamp seat went from 300k to 350k ten days ago.
  const oldBootcamp = db
    .insert(mTicketType)
    .values({
      ticketTypeId: "tt-data-reg",
      eventId: "evt-datacamp",
      classCode: "REGULAR",
      name: "Bootcamp seat",
      price: 300_000,
      quota: 30,
      validFrom: at(-60 * DAY),
      validTo: at(-10 * DAY),
      isCurrent: false,
      changedBy: "Andi Pratama",
    })
    .returning()
    .get();
  db.run(
    sql`UPDATE m_ticket_type SET valid_from = ${at(-10 * DAY).getTime()} WHERE ticket_type_key = ${ticketKey.get("tt-data-reg")}`
  );

  /* ---------------- Bank accounts ---------------- */
  db.insert(mBankAccount)
    .values([
      {
        id: "acc-bca",
        bankCode: "014",
        accountNumber: "5270123456",
        accountHolder: "PT TiketKu Nusantara",
        approvedBy: steward.name,
        approvedAt: at(-80 * DAY),
      },
      {
        id: "acc-mandiri",
        bankCode: "008",
        accountNumber: "1230009876543",
        accountHolder: "PT TiketKu Nusantara",
        approvedBy: steward.name,
        approvedAt: at(-80 * DAY),
      },
    ])
    .run();
  db.insert(mdmChangeRequest)
    .values({
      id: newId(),
      entityType: "bank_account",
      entityId: "acc-mandiri",
      action: "UPDATE",
      payload: {
        bankCode: "008",
        accountNumber: "1230009999000",
        accountHolder: "PT TiketKu Nusantara",
      },
      previous: {
        bankCode: "008",
        accountNumber: "1230009876543",
        accountHolder: "PT TiketKu Nusantara",
      },
      reason: "Finance moved collections to a new Mandiri account.",
      requestedBy: admin.name,
      createdAt: at(-2 * HOUR),
    })
    .run();

  /* ---------------- Participants ---------------- */
  interface P {
    cityCode: string | null;
    email: string;
    fullName: string;
    id: string;
    identityNumber: string | null;
    identityTypeCode: string | null;
    isVerified?: boolean;
    phone: string | null;
    source?: string;
    userId?: string;
  }
  const participants: P[] = [
    {
      id: "p-rina",
      userId: participantUserId,
      fullName: "Rina Wijaya",
      email: "participant@tiketku.test",
      phone: "+6281298765432",
      identityTypeCode: "KTP",
      identityNumber: "3171045708950002",
      cityCode: "3171",
      isVerified: true,
    },
    // Duplicate of Rina from an old event list: typo in name, same phone and NIK.
    {
      id: "p-rina-legacy",
      fullName: "Rina Wijayah",
      email: "rina.wijaya95@yahoo.co.id",
      phone: "+6281298765432",
      identityTypeCode: "KTP",
      identityNumber: "3171045708950002",
      cityCode: null,
      source: "LEGACY_IMPORT",
    },
    {
      id: "p-budi",
      fullName: "Budi Santoso",
      email: "budi.santoso@gmail.com",
      phone: "+6281234567890",
      identityTypeCode: "KTP",
      identityNumber: "3273011203900005",
      cityCode: "3273",
      isVerified: true,
    },
    {
      id: "p-budi-2",
      fullName: "Budi Santosa",
      email: "b.santoso@outlook.com",
      phone: "+6281234567890",
      identityTypeCode: null,
      identityNumber: null,
      cityCode: "3273",
      source: "LEGACY_IMPORT",
    },
    {
      id: "p-siti",
      fullName: "Siti Rahma",
      email: "siti.rahma@gmail.com",
      phone: "+6285711223344",
      identityTypeCode: "KTM",
      identityNumber: "1301194055",
      cityCode: "3273",
      isVerified: true,
    },
    {
      id: "p-siti-2",
      fullName: "Siti Rahmah",
      email: "SITI.RAHMA@gmail.com",
      phone: "+6285711223300",
      identityTypeCode: "KTM",
      identityNumber: "1301194055",
      cityCode: "3273",
      source: "LEGACY_IMPORT",
    },
    {
      id: "p-agus",
      fullName: "Agus Hidayat",
      email: "agus.hidayat@gmail.com",
      phone: "+6281355557777",
      identityTypeCode: "KTP",
      identityNumber: "3578021508880003",
      cityCode: "3578",
      isVerified: true,
    },
    {
      id: "p-made",
      fullName: "I Made Surya",
      email: "made.surya@gmail.com",
      phone: "+6281999001122",
      identityTypeCode: "KTP",
      identityNumber: "5171032002920001",
      cityCode: "5171",
      isVerified: true,
    },
    {
      id: "p-putri",
      fullName: "Putri Maharani",
      email: "putri.maharani@gmail.com",
      phone: "+6287788990011",
      identityTypeCode: "PASSPORT",
      identityNumber: "C1234567",
      cityCode: "3174",
      isVerified: true,
    },
    {
      id: "p-yoga",
      fullName: "Yoga Pratama",
      email: "yoga.pratama@gmail.com",
      phone: "+6281288776655",
      identityTypeCode: "SIM",
      identityNumber: "920315123456",
      cityCode: "3276",
      isVerified: true,
    },
    {
      id: "p-lina",
      fullName: "Lina Kartika",
      email: "lina.kartika@gmail.com",
      phone: "+6281377889900",
      identityTypeCode: "KTP",
      identityNumber: "3374055507970001",
      cityCode: "3374",
      isVerified: true,
    },
    {
      id: "p-fajar",
      fullName: "Fajar Nugroho",
      email: "fajar.nugroho@gmail.com",
      phone: "+6285600112233",
      identityTypeCode: "KTP",
      identityNumber: "3471012101940004",
      cityCode: "3471",
      isVerified: true,
    },
    // Data quality issues from a legacy import.
    {
      id: "p-bad-phone",
      fullName: "Dimas Anggara",
      email: "dimas.anggara@gmail.com",
      phone: "0812-345",
      identityTypeCode: "KTP",
      identityNumber: "31710412",
      cityCode: "3172",
      source: "LEGACY_IMPORT",
    },
    {
      id: "p-bad-email",
      fullName: "Maya Sari",
      email: "maya.sari@gmail",
      phone: "+6281511223344",
      identityTypeCode: null,
      identityNumber: null,
      cityCode: null,
      source: "LEGACY_IMPORT",
    },
    {
      id: "p-nina",
      fullName: "Nina Oktaviani",
      email: "nina.okta@gmail.com",
      phone: "+6281277665544",
      identityTypeCode: "KTP",
      identityNumber: "3175064410990006",
      cityCode: "3175",
      isVerified: true,
    },
  ];
  for (const p of participants) {
    db.insert(mParticipant)
      .values({
        ...p,
        isVerified: p.isVerified ?? false,
        source: p.source ?? "SELF_SIGNUP",
        createdAt: at(-30 * DAY),
        updatedAt: at(-30 * DAY),
      })
      .run();
  }

  /* ---------------- Registrations & payments ---------------- */
  interface R {
    checkedIn?: boolean;
    code?: string;
    createdDaysAgo: number;
    eventId: string;
    method?: string;
    participantId: string;
    paymentStatus?: string;
    priceKey?: number;
    proof?: boolean;
    rejection?: string;
    status: string;
    ticketTypeId: string;
  }
  const priceOf = (ticketTypeId: string) =>
    ticketTypes.find((t) => t[0] === ticketTypeId)?.[4] ?? 0;
  const regs: R[] = [
    {
      code: "TK-RINA01",
      participantId: "p-rina",
      ticketTypeId: "tt-dev-eb",
      eventId: "evt-devsummit",
      status: "CONFIRMED",
      method: "VIRTUAL_ACCOUNT",
      paymentStatus: "VERIFIED",
      createdDaysAgo: 12,
    },
    {
      code: "TK-RINA02",
      participantId: "p-rina",
      ticketTypeId: "tt-run-reg",
      eventId: "evt-run10k",
      status: "CONFIRMED",
      method: "QRIS",
      paymentStatus: "VERIFIED",
      createdDaysAgo: 8,
    },
    {
      code: "TK-RINA03",
      participantId: "p-rina-legacy",
      ticketTypeId: "tt-data-reg",
      eventId: "evt-datacamp",
      status: "CONFIRMED",
      method: "BANK_TRANSFER",
      paymentStatus: "VERIFIED",
      createdDaysAgo: 15,
      priceKey: oldBootcamp.ticketTypeKey,
    },
    {
      code: "TK-BUDI01",
      participantId: "p-budi",
      ticketTypeId: "tt-dev-reg",
      eventId: "evt-devsummit",
      status: "AWAITING_PAYMENT",
      method: "BANK_TRANSFER",
      paymentStatus: "PENDING",
      createdDaysAgo: 0,
      proof: true,
    },
    {
      code: "TK-SITI01",
      participantId: "p-siti",
      ticketTypeId: "tt-data-reg",
      eventId: "evt-datacamp",
      status: "AWAITING_PAYMENT",
      method: "BANK_TRANSFER",
      paymentStatus: "PENDING",
      createdDaysAgo: 0,
      proof: true,
    },
    {
      code: "TK-AGUS01",
      participantId: "p-agus",
      ticketTypeId: "tt-run-reg",
      eventId: "evt-run10k",
      status: "ATTENDED",
      method: "E_WALLET",
      paymentStatus: "VERIFIED",
      createdDaysAgo: 20,
      checkedIn: true,
    },
    {
      code: "TK-AGUS02",
      participantId: "p-agus",
      ticketTypeId: "tt-dev-vip",
      eventId: "evt-devsummit",
      status: "CONFIRMED",
      method: "BANK_TRANSFER",
      paymentStatus: "VERIFIED",
      createdDaysAgo: 18,
    },
    {
      code: "TK-MADE01",
      participantId: "p-made",
      ticketTypeId: "tt-jazz-vip",
      eventId: "evt-sunsetjazz",
      status: "CONFIRMED",
      method: "VIRTUAL_ACCOUNT",
      paymentStatus: "VERIFIED",
      createdDaysAgo: 6,
    },
    {
      code: "TK-PUTR01",
      participantId: "p-putri",
      ticketTypeId: "tt-jazz-reg",
      eventId: "evt-sunsetjazz",
      status: "CONFIRMED",
      method: "QRIS",
      paymentStatus: "VERIFIED",
      createdDaysAgo: 5,
    },
    {
      code: "TK-YOGA01",
      participantId: "p-yoga",
      ticketTypeId: "tt-run-reg",
      eventId: "evt-run10k",
      status: "CONFIRMED",
      method: "VIRTUAL_ACCOUNT",
      paymentStatus: "VERIFIED",
      createdDaysAgo: 9,
    },
    {
      code: "TK-LINA01",
      participantId: "p-lina",
      ticketTypeId: "tt-design-reg",
      eventId: "evt-designclass",
      status: "CONFIRMED",
      method: "BANK_TRANSFER",
      paymentStatus: "VERIFIED",
      createdDaysAgo: 4,
    },
    {
      code: "TK-FAJR01",
      participantId: "p-fajar",
      ticketTypeId: "tt-design-reg",
      eventId: "evt-designclass",
      status: "CONFIRMED",
      method: "E_WALLET",
      paymentStatus: "VERIFIED",
      createdDaysAgo: 3,
    },
    {
      code: "TK-NINA01",
      participantId: "p-nina",
      ticketTypeId: "tt-dev-reg",
      eventId: "evt-devsummit",
      status: "EXPIRED",
      createdDaysAgo: 4,
    },
    {
      code: "TK-NINA02",
      participantId: "p-nina",
      ticketTypeId: "tt-jazz-reg",
      eventId: "evt-sunsetjazz",
      status: "AWAITING_PAYMENT",
      method: "BANK_TRANSFER",
      paymentStatus: "REJECTED",
      rejection: "BLURRY_PROOF",
      createdDaysAgo: 0,
      proof: true,
    },
    {
      code: "TK-YOGA02",
      participantId: "p-yoga",
      ticketTypeId: "tt-jazz-reg",
      eventId: "evt-sunsetjazz",
      status: "REFUNDED",
      method: "QRIS",
      paymentStatus: "REFUNDED",
      createdDaysAgo: 25,
    },
    {
      code: "TK-MADE02",
      participantId: "p-made",
      ticketTypeId: "tt-run-reg",
      eventId: "evt-run10k",
      status: "CANCELLED",
      createdDaysAgo: 2,
    },
  ];

  for (const r of regs) {
    const id = newId();
    const createdAt = at(-r.createdDaysAgo * DAY - 3 * HOUR);
    const key = r.priceKey ?? (ticketKey.get(r.ticketTypeId) as number);
    const amount =
      r.priceKey === oldBootcamp.ticketTypeKey
        ? 300_000
        : priceOf(r.ticketTypeId);
    const awaiting = r.status === "AWAITING_PAYMENT";
    db.insert(tRegistration)
      .values({
        id,
        code: r.code ?? newRegistrationCode(),
        participantId: r.participantId,
        eventId: r.eventId,
        ticketTypeKey: key,
        ticketTypeId: r.ticketTypeId,
        amount,
        statusCode: r.status,
        expiresAt: awaiting
          ? at(20 * HOUR)
          : new Date(createdAt.getTime() + DAY),
        qrToken: newQrToken(),
        confirmedAt: ["CONFIRMED", "ATTENDED"].includes(r.status)
          ? new Date(createdAt.getTime() + 2 * HOUR)
          : null,
        createdAt,
        updatedAt: createdAt,
      })
      .run();
    if (r.method && r.paymentStatus) {
      const isGateway = ["VIRTUAL_ACCOUNT", "QRIS", "E_WALLET"].includes(
        r.method
      );
      db.insert(tPayment)
        .values({
          id: newId(),
          registrationId: id,
          methodCode: r.method,
          amount,
          statusCode: r.paymentStatus,
          bankAccountId: r.method === "BANK_TRANSFER" ? "acc-bca" : null,
          payerName: r.method === "BANK_TRANSFER" ? "Account holder" : null,
          proofFile: r.proof ? "sample-transfer-proof.svg" : null,
          vaNumber:
            r.method === "VIRTUAL_ACCOUNT"
              ? `8808${Math.floor(Math.random() * 1e10)}`
              : null,
          externalRef: isGateway ? `MP-${r.code}` : null,
          externalStatus:
            isGateway && r.paymentStatus === "VERIFIED" ? "settlement" : null,
          rejectionReasonCode: r.rejection ?? null,
          reviewedBy: r.paymentStatus === "PENDING" ? null : admin.name,
          reviewedAt:
            r.paymentStatus === "PENDING"
              ? null
              : new Date(createdAt.getTime() + 2 * HOUR),
          createdAt: new Date(createdAt.getTime() + HOUR),
          updatedAt: new Date(createdAt.getTime() + HOUR),
        })
        .run();
    }
    if (r.checkedIn) {
      db.insert(tCheckin)
        .values({
          id: newId(),
          registrationId: id,
          checkedInAt: at(-1 * HOUR),
          checkedInBy: admin.name,
          method: "SCAN",
        })
        .run();
    }
  }

  /* ---------------- Audit trail samples ---------------- */
  db.insert(auditLog)
    .values([
      {
        entityType: "ticket_type",
        entityId: "tt-data-reg",
        action: "UPDATE",
        actorId: admin.id,
        actorName: admin.name,
        oldValue: { price: 300_000, quota: 30 },
        newValue: { price: 350_000, quota: 30 },
        createdAt: at(-10 * DAY),
      },
      {
        entityType: "venue",
        entityId: "ven-cowork",
        action: "UPDATE",
        actorId: steward.id,
        actorName: steward.name,
        oldValue: { capacity: 50, address: "Jl. Kemang Raya No.12" },
        newValue: { capacity: 80, address: "Jl. Kemang Raya No.12, Lantai 2" },
        createdAt: at(-20 * DAY),
      },
      {
        entityType: "ref_value",
        entityId: "PAYMENT_METHOD/CASH_ON_SITE",
        action: "DEACTIVATE",
        actorId: steward.id,
        actorName: steward.name,
        oldValue: { isActive: true },
        newValue: { isActive: false },
        createdAt: at(-40 * DAY),
      },
    ])
    .run();

  const candidates = scanDuplicates();

  mkdirSync("./data/uploads", { recursive: true });
  writeFileSync(
    "./data/uploads/sample-transfer-proof.svg",
    `<svg xmlns="http://www.w3.org/2000/svg" width="420" height="560" viewBox="0 0 420 560"><rect width="420" height="560" fill="#ffffff"/><rect width="420" height="72" fill="#0060af"/><text x="24" y="46" font-family="Arial" font-size="24" fill="#fff" font-weight="bold">m-Transfer</text><text x="24" y="120" font-family="Arial" font-size="16" fill="#334">Transfer successful</text><text x="24" y="170" font-family="Arial" font-size="13" fill="#667">To account</text><text x="24" y="192" font-family="Arial" font-size="16" fill="#112">BCA 5270123456</text><text x="24" y="214" font-family="Arial" font-size="14" fill="#112">PT TiketKu Nusantara</text><text x="24" y="262" font-family="Arial" font-size="13" fill="#667">Amount</text><text x="24" y="290" font-family="Arial" font-size="26" fill="#112" font-weight="bold">Rp 250.000</text><text x="24" y="340" font-family="Arial" font-size="13" fill="#667">Reference</text><text x="24" y="362" font-family="Arial" font-size="16" fill="#112">Sample proof for demo</text><text x="24" y="520" font-family="Arial" font-size="11" fill="#99a">Demo image generated by the TiketKu seed script</text></svg>`
  );

  console.log(`Seed complete. ${candidates} duplicate candidates detected.`);
  console.log(`Demo password for every account: ${DEMO_PASSWORD}`);
  console.log("  participant@tiketku.test  (Participant)");
  console.log("  admin@tiketku.test        (Admin / operations)");
  console.log("  steward@tiketku.test      (Data steward)");
};

await main();
