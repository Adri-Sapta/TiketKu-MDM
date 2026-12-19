import { randomBytes, randomUUID } from "node:crypto";

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export const newId = () => randomUUID();

export const randomCode = (length: number) => {
  const bytes = randomBytes(length);
  let out = "";
  for (const byte of bytes) {
    out += CODE_ALPHABET[byte % CODE_ALPHABET.length];
  }
  return out;
};

export const newRegistrationCode = () => `TK-${randomCode(6)}`;
export const newQrToken = () => randomBytes(12).toString("hex");
