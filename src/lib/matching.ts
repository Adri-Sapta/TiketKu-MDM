import { normalizeEmail, normalizeIdentity, normalizePhone } from "./dq";

const DIACRITIC_RE = /[\u0300-\u036f]/gu;
const NON_ALPHA_RE = /[^a-z ]/gu;
const SPACES_RE = /\s+/gu;

/** Classic Levenshtein edit distance (two-row dynamic programming). */
export const levenshtein = (a: string, b: string): number => {
  if (a === b) {
    return 0;
  }
  if (!a.length) {
    return b.length;
  }
  if (!b.length) {
    return a.length;
  }
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const curr = [i];
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    prev = curr;
  }
  return prev[b.length];
};

export const nameKey = (name: string) =>
  name
    .normalize("NFD")
    .replace(DIACRITIC_RE, "")
    .toLowerCase()
    .replace(NON_ALPHA_RE, " ")
    .replace(SPACES_RE, " ")
    .trim();

/** Similarity between 0 and 1, where 1 is identical. */
export const nameSimilarity = (a: string, b: string) => {
  const x = nameKey(a);
  const y = nameKey(b);
  const longest = Math.max(x.length, y.length);
  if (!longest) {
    return 0;
  }
  return 1 - levenshtein(x, y) / longest;
};

export interface MatchRecord {
  cityCode: string | null;
  email: string;
  fullName: string;
  id: string;
  identityNumber: string | null;
  phone: string | null;
}

export interface MatchResult {
  reasons: string[];
  score: number;
}

export const NAME_THRESHOLD = 0.8;
export const MATCH_THRESHOLD = 50;

/**
 * Weighted deterministic + fuzzy matching. Score is 0–100.
 * Identity number is the strongest signal, followed by email and phone.
 */
export const scorePair = (a: MatchRecord, b: MatchRecord): MatchResult => {
  const reasons: string[] = [];
  let score = 0;
  if (
    a.identityNumber &&
    b.identityNumber &&
    normalizeIdentity(a.identityNumber) === normalizeIdentity(b.identityNumber)
  ) {
    score += 50;
    reasons.push("Same identity number");
  }
  if (normalizeEmail(a.email) === normalizeEmail(b.email)) {
    score += 40;
    reasons.push("Same email");
  }
  if (
    a.phone &&
    b.phone &&
    normalizePhone(a.phone) === normalizePhone(b.phone)
  ) {
    score += 30;
    reasons.push("Same phone number");
  }
  const similarity = nameSimilarity(a.fullName, b.fullName);
  if (similarity >= NAME_THRESHOLD) {
    score += Math.round(similarity * 30);
    reasons.push(`Similar name (${Math.round(similarity * 100)}% match)`);
  }
  if (score > 0 && a.cityCode && a.cityCode === b.cityCode) {
    score += 5;
    reasons.push("Same city");
  }
  return { score: Math.min(score, 100), reasons };
};
