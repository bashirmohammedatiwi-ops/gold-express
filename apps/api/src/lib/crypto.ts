import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  randomInt,
  timingSafeEqual,
} from "node:crypto";
import { hash, verify } from "@node-rs/argon2";

// ─── كلمات المرور ───
// إعدادات OWASP لخوارزمية Argon2id، وهي النوع الافتراضي للمكتبة
const ARGON = { memoryCost: 19456, timeCost: 2, parallelism: 1 };

export const hashPassword = (password: string): Promise<string> => hash(password, ARGON);

let decoy: Promise<string> | undefined;
/** عند غياب الحساب نفحص بصمة وهمية، فلا يكشف زمن الرد أن الرقم غير مسجل */
export async function verifyPassword(stored: string | null, password: string): Promise<boolean> {
  decoy ??= hashPassword(randomBytes(16).toString("hex"));
  const ok = await verify(stored ?? (await decoy), password);
  return stored !== null && ok;
}

// بلا أحرف متشابهة مثل 0/O و1/l، لأن الكلمة تُقرأ وتُكتب باليد
const TEMP_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
export function temporaryPassword(): string {
  const chars = Array.from({ length: 12 }, () => TEMP_ALPHABET[randomInt(TEMP_ALPHABET.length)]);
  return [chars.slice(0, 4), chars.slice(4, 8), chars.slice(8)].map((p) => p.join("")).join("-");
}

// ─── رموز الجلسات ───
export const newToken = (): string => randomBytes(32).toString("base64url");
/** رمز صفحة الزبون. يُطبع في رمز QR على الملصق، فيبقى قصيراً */
export const newTrackingToken = (): string => randomBytes(18).toString("base64url");
export const sha256 = (value: string): string => createHash("sha256").update(value).digest("hex");

/** بصمة يمكن مطابقتها ولا يمكن رجوعها إلى الأصل بلا المفتاح */
export const fingerprint = (value: string, key: Buffer): string =>
  createHmac("sha256", key).update(value).digest("base64url");

// ─── تشفير الأسرار المحفوظة ───
export function encryptSecret(plain: string, key: Buffer): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64");
}

/** يجرب المفاتيح بالترتيب. توقيع GCM يكشف المفتاح الخطأ، فلا ينتج نصاً مشوهاً */
export function decryptSecret(stored: string, keys: readonly Buffer[]): string {
  for (const key of keys) {
    try {
      return decryptWith(stored, key);
    } catch {
      // ليس هذا المفتاح
    }
  }
  throw new Error("secret cannot be decrypted with the configured keys");
}

function decryptWith(stored: string, key: Buffer): string {
  const raw = Buffer.from(stored, "base64");
  const decipher = createDecipheriv("aes-256-gcm", key, raw.subarray(0, 12), { authTagLength: 16 });
  decipher.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8");
}

// ─── التحقق بخطوتين (RFC 6238) ───
const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const STEP_SECONDS = 30;

function toBase32(bytes: Buffer): string {
  let bits = "";
  for (const byte of bytes) bits += byte.toString(2).padStart(8, "0");
  return (bits.match(/.{1,5}/g) ?? [])
    .map((chunk) => BASE32[Number.parseInt(chunk.padEnd(5, "0"), 2)])
    .join("");
}

function fromBase32(text: string): Buffer {
  let bits = "";
  for (const char of text) bits += BASE32.indexOf(char).toString(2).padStart(5, "0");
  return Buffer.from((bits.match(/.{8}/g) ?? []).map((byte) => Number.parseInt(byte, 2)));
}

export const newTotpSecret = (): string => toBase32(randomBytes(20));
export const totpStep = (now = Date.now()): number => Math.floor(now / 1000 / STEP_SECONDS);

export function totpCode(secret: string, step: number): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const mac = createHmac("sha1", fromBase32(secret)).update(counter).digest();
  const offset = (mac.at(-1) ?? 0) & 0x0f;
  return String((mac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

/** يرجع الخطوة الزمنية المطابقة، مع سماح 30 ثانية قبلها وبعدها، أو null */
export function matchTotp(
  secret: string,
  code: string,
  lastStep: number | null,
  now = Date.now(),
): number | null {
  if (!/^\d{6}$/.test(code)) return null;
  const current = totpStep(now);
  for (const step of [current, current - 1, current + 1]) {
    if (lastStep !== null && step <= lastStep) continue;
    if (timingSafeEqual(Buffer.from(totpCode(secret, step)), Buffer.from(code))) return step;
  }
  return null;
}

export const newRecoveryCodes = (): string[] =>
  Array.from({ length: 8 }, () => toBase32(randomBytes(7)).slice(0, 10));
