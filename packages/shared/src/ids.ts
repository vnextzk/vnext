import { customAlphabet } from "nanoid";

const nano = customAlphabet("0123456789abcdefghijklmnopqrstuvwxyz", 12);
const subdomainNano = customAlphabet("0123456789abcdefghijklmnopqrstuvwxyz", 6);
const tokenNano = customAlphabet(
  "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ",
  40,
);

export function createId(prefix: string): string {
  return `${prefix}_${nano()}`;
}

export function createTimeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}${nano()}`;
}

export function createRandomSubdomain(): string {
  return subdomainNano();
}

export function createCliToken(): string {
  return `vnext_tok_${tokenNano()}`;
}

export function createSessionToken(): string {
  return `vnext_sess_${tokenNano()}`;
}
