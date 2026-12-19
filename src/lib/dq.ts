/**
 * Data quality rules shared by the client (instant feedback) and the server
 * (authoritative validation). Each rule returns a human-readable issue or null.
 */

export interface DqIssue {
  field: string;
  message: string;
  rule: string;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/u;
const PHONE_RE = /^\+628\d{7,11}$/u;
const NIK_RE = /^\d{16}$/u;
const PASSPORT_RE = /^[A-Z]\d{7}$/u;
const SIM_RE = /^\d{12,14}$/u;
const KTM_RE = /^[A-Z0-9]{5,20}$/u;
const NPWP_RE = /^\d{15,16}$/u;
const NON_DIGIT_RE = /\D/gu;
const WHITESPACE_RE = /\s+/gu;

export const normalizeEmail = (value: string) => value.trim().toLowerCase();

/** Normalize Indonesian phone numbers (08xx, 628xx, +628xx) to +628xx. */
export const normalizePhone = (value: string) => {
  const digits = value.replace(NON_DIGIT_RE, "");
  if (digits.startsWith("0")) {
    return `+62${digits.slice(1)}`;
  }
  if (digits.startsWith("62")) {
    return `+${digits}`;
  }
  if (digits.startsWith("8")) {
    return `+62${digits}`;
  }
  return value.trim();
};

export const normalizeName = (value: string) =>
  value.trim().replace(WHITESPACE_RE, " ");

export const normalizeIdentity = (value: string) =>
  value.trim().toUpperCase().replace(WHITESPACE_RE, "");

export const isValidEmail = (value: string) => EMAIL_RE.test(value);
export const isValidPhone = (value: string) => PHONE_RE.test(value);
export const isValidTaxId = (value: string) =>
  NPWP_RE.test(value.replace(NON_DIGIT_RE, ""));

export const validateIdentity = (
  type: string | null | undefined,
  value: string | null | undefined
): string | null => {
  if (!(type && value)) {
    return null;
  }
  switch (type) {
    case "KTP":
      return NIK_RE.test(value) ? null : "NIK must be exactly 16 digits.";
    case "PASSPORT":
      return PASSPORT_RE.test(value)
        ? null
        : "Passport number must be 1 letter followed by 7 digits.";
    case "SIM":
      return SIM_RE.test(value)
        ? null
        : "Driving licence number must be 12 to 14 digits.";
    case "KTM":
      return KTM_RE.test(value)
        ? null
        : "Student ID must be 5 to 20 letters or digits.";
    default:
      return null;
  }
};

export interface ParticipantInput {
  cityCode?: string | null;
  email?: string | null;
  fullName?: string | null;
  identityNumber?: string | null;
  identityTypeCode?: string | null;
  phone?: string | null;
}

export const PARTICIPANT_FIELDS = [
  "fullName",
  "email",
  "phone",
  "identityTypeCode",
  "identityNumber",
  "cityCode",
] as const;

export const FIELD_LABELS: Record<string, string> = {
  fullName: "Full name",
  email: "Email",
  phone: "Phone",
  identityTypeCode: "Identity type",
  identityNumber: "Identity number",
  cityCode: "City",
};

/** Validate a participant record. Missing fields count as completeness issues. */
export const checkParticipant = (p: ParticipantInput): DqIssue[] => {
  const issues: DqIssue[] = [];
  for (const field of PARTICIPANT_FIELDS) {
    if (!p[field]) {
      issues.push({
        field,
        rule: "COMPLETENESS",
        message: `${FIELD_LABELS[field]} is missing.`,
      });
    }
  }
  if (p.fullName && p.fullName.trim().length < 3) {
    issues.push({
      field: "fullName",
      rule: "FORMAT",
      message: "Full name needs at least 3 characters.",
    });
  }
  if (p.email && !isValidEmail(p.email)) {
    issues.push({
      field: "email",
      rule: "FORMAT",
      message: "Email format is invalid.",
    });
  }
  if (p.phone && !isValidPhone(p.phone)) {
    issues.push({
      field: "phone",
      rule: "FORMAT",
      message: "Phone must be an Indonesian mobile number (+628…).",
    });
  }
  const identityError = validateIdentity(p.identityTypeCode, p.identityNumber);
  if (identityError) {
    issues.push({
      field: "identityNumber",
      rule: "FORMAT",
      message: identityError,
    });
  }
  return issues;
};

/** Capacity rule: a venue must hold at least the total ticket quota of an event. */
export const checkCapacity = (capacity: number, totalQuota: number) =>
  capacity >= totalQuota
    ? null
    : `Venue capacity (${capacity}) is lower than the total ticket quota (${totalQuota}).`;
