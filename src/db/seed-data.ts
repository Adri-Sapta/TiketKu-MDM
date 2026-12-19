interface DomainSeed {
  code: string;
  description: string;
  isSystem?: boolean;
  name: string;
  parentDomain?: string;
  standardSource: string;
  values: [code: string, label: string, parent?: string][];
}

/**
 * Reference data. Codes are English (the UI is English); regional and bank
 * codes keep their official numeric codes from the standard source.
 */
export const REF_DOMAINS: DomainSeed[] = [
  {
    code: "REGISTRATION_STATUS",
    name: "Registration status",
    description: "Lifecycle of a ticket registration (state machine).",
    standardSource: "Internal",
    isSystem: true,
    values: [
      ["DRAFT", "Draft"],
      ["AWAITING_PAYMENT", "Awaiting payment"],
      ["CONFIRMED", "Confirmed"],
      ["ATTENDED", "Attended"],
      ["CANCELLED", "Cancelled"],
      ["EXPIRED", "Expired"],
      ["REFUNDED", "Refunded"],
    ],
  },
  {
    code: "PAYMENT_STATUS",
    name: "Payment status",
    description: "Standard payment states used by finance reports.",
    standardSource: "Internal",
    isSystem: true,
    values: [
      ["PENDING", "Pending"],
      ["VERIFIED", "Verified"],
      ["REJECTED", "Rejected"],
      ["REFUNDED", "Refunded"],
    ],
  },
  {
    code: "PAYMENT_METHOD",
    name: "Payment method",
    description: "Ways a participant can pay.",
    standardSource: "Internal",
    values: [
      ["BANK_TRANSFER", "Bank transfer"],
      ["QRIS", "QRIS"],
      ["E_WALLET", "E-wallet"],
      ["VIRTUAL_ACCOUNT", "Virtual account"],
    ],
  },
  {
    code: "BANK",
    name: "Bank",
    description: "Indonesian bank codes (sandi bank).",
    standardSource: "Bank Indonesia",
    values: [
      ["002", "BRI"],
      ["008", "Bank Mandiri"],
      ["009", "BNI"],
      ["014", "BCA"],
      ["022", "CIMB Niaga"],
      ["451", "Bank Syariah Indonesia"],
    ],
  },
  {
    code: "PROVINCE",
    name: "Province",
    description: "Province codes (kode wilayah).",
    standardSource: "Kemendagri",
    values: [
      ["12", "Sumatera Utara"],
      ["31", "DKI Jakarta"],
      ["32", "Jawa Barat"],
      ["33", "Jawa Tengah"],
      ["34", "DI Yogyakarta"],
      ["35", "Jawa Timur"],
      ["51", "Bali"],
    ],
  },
  {
    code: "CITY",
    name: "City / regency",
    description: "City and regency codes (kode wilayah), child of province.",
    standardSource: "Kemendagri",
    parentDomain: "PROVINCE",
    values: [
      ["1275", "Kota Medan", "12"],
      ["3171", "Jakarta Selatan", "31"],
      ["3172", "Jakarta Timur", "31"],
      ["3173", "Jakarta Pusat", "31"],
      ["3174", "Jakarta Barat", "31"],
      ["3175", "Jakarta Utara", "31"],
      ["3271", "Kota Bogor", "32"],
      ["3273", "Kota Bandung", "32"],
      ["3275", "Kota Bekasi", "32"],
      ["3276", "Kota Depok", "32"],
      ["3372", "Kota Surakarta", "33"],
      ["3374", "Kota Semarang", "33"],
      ["3404", "Kabupaten Sleman", "34"],
      ["3471", "Kota Yogyakarta", "34"],
      ["3573", "Kota Malang", "35"],
      ["3578", "Kota Surabaya", "35"],
      ["5103", "Kabupaten Badung", "51"],
      ["5171", "Kota Denpasar", "51"],
    ],
  },
  {
    code: "CURRENCY",
    name: "Currency",
    description: "Currency codes.",
    standardSource: "ISO 4217",
    values: [
      ["IDR", "Indonesian rupiah"],
      ["USD", "US dollar"],
      ["SGD", "Singapore dollar"],
      ["MYR", "Malaysian ringgit"],
    ],
  },
  {
    code: "COUNTRY",
    name: "Country",
    description: "Country codes (alpha-2).",
    standardSource: "ISO 3166-1",
    values: [
      ["ID", "Indonesia"],
      ["MY", "Malaysia"],
      ["SG", "Singapore"],
    ],
  },
  {
    code: "EVENT_CATEGORY",
    name: "Event category",
    description: "Top-level event categories.",
    standardSource: "Internal",
    values: [
      ["SEMINAR", "Seminar"],
      ["CONCERT", "Concert"],
      ["WORKSHOP", "Workshop"],
      ["SPORTS", "Sports"],
    ],
  },
  {
    code: "EVENT_SUBCATEGORY",
    name: "Event subcategory",
    description: "Subcategories, child of event category.",
    standardSource: "Internal",
    parentDomain: "EVENT_CATEGORY",
    values: [
      ["TECH_TALK", "Technology talk", "SEMINAR"],
      ["BUSINESS_TALK", "Business talk", "SEMINAR"],
      ["POP", "Pop", "CONCERT"],
      ["JAZZ", "Jazz", "CONCERT"],
      ["DESIGN_CLASS", "Design class", "WORKSHOP"],
      ["DATA_CLASS", "Data class", "WORKSHOP"],
      ["RUNNING", "Running", "SPORTS"],
      ["FUTSAL", "Futsal", "SPORTS"],
    ],
  },
  {
    code: "EVENT_STATUS",
    name: "Event status",
    description: "Lifecycle of an event.",
    standardSource: "Internal",
    isSystem: true,
    values: [
      ["DRAFT", "Draft"],
      ["PUBLISHED", "Published"],
      ["CLOSED", "Sales closed"],
      ["COMPLETED", "Completed"],
      ["CANCELLED", "Cancelled"],
    ],
  },
  {
    code: "TICKET_CLASS",
    name: "Ticket class",
    description: "Ticket classes offered by events.",
    standardSource: "Internal",
    values: [
      ["EARLY_BIRD", "Early bird"],
      ["REGULAR", "Regular"],
      ["VIP", "VIP"],
    ],
  },
  {
    code: "IDENTITY_TYPE",
    name: "Identity type",
    description: "Accepted identity documents.",
    standardSource: "Internal",
    values: [
      ["KTP", "KTP (national ID)"],
      ["KTM", "KTM (student ID)"],
      ["PASSPORT", "Passport"],
      ["SIM", "SIM (driving licence)"],
    ],
  },
  {
    code: "REJECTION_REASON",
    name: "Payment rejection reason",
    description: "Why a payment proof was rejected.",
    standardSource: "Internal",
    values: [
      ["AMOUNT_MISMATCH", "Amount does not match"],
      ["BLURRY_PROOF", "Proof is blurry or unreadable"],
      ["WRONG_ACCOUNT", "Paid to the wrong account"],
      ["DUPLICATE_PROOF", "Proof was already used"],
    ],
  },
];

/** External code → internal code mappings. */
export const CROSSWALKS: [
  source: string,
  domain: string,
  external: string,
  internal: string,
  note?: string,
][] = [
  ["MOCKPAY", "PAYMENT_STATUS", "settlement", "VERIFIED", "Funds settled"],
  ["MOCKPAY", "PAYMENT_STATUS", "capture", "VERIFIED", "Card captured"],
  ["MOCKPAY", "PAYMENT_STATUS", "pending", "PENDING", "Waiting for payer"],
  ["MOCKPAY", "PAYMENT_STATUS", "deny", "REJECTED", "Declined by issuer"],
  ["MOCKPAY", "PAYMENT_STATUS", "cancel", "REJECTED", "Cancelled"],
  ["MOCKPAY", "PAYMENT_STATUS", "expire", "REJECTED", "Payment code expired"],
  ["MOCKPAY", "PAYMENT_STATUS", "refund", "REFUNDED", "Refunded"],
  ["MOCKPAY", "PAYMENT_METHOD", "bank_transfer", "VIRTUAL_ACCOUNT"],
  ["MOCKPAY", "PAYMENT_METHOD", "qris", "QRIS"],
  ["MOCKPAY", "PAYMENT_METHOD", "gopay", "E_WALLET"],
  ["LEGACY_FORM", "PROVINCE", "Jkt", "31", "Free-text from old forms"],
  ["LEGACY_FORM", "PROVINCE", "Jakarta", "31", "Free-text from old forms"],
  ["LEGACY_FORM", "PROVINCE", "DKI Jakarta", "31", "Free-text from old forms"],
  ["LEGACY_FORM", "PROVINCE", "Jabar", "32", "Free-text from old forms"],
];
