import { describe, expect, test } from "vitest";
import {
  decryptSecret,
  encryptSecret,
  matchTotp,
  temporaryPassword,
  totpCode,
  totpStep,
} from "../src/lib/crypto.ts";

// السر والقيم من ملحق RFC 6238 (آخر 6 أرقام)
const SECRET = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";

describe("رمز التحقق بخطوتين", () => {
  test.each([
    [59, "287082"],
    [1111111109, "081804"],
    [1234567890, "005924"],
    [20000000000, "353130"],
  ])("يطابق المعيار عند %s", (seconds, code) => {
    expect(totpCode(SECRET, totpStep(seconds * 1000))).toBe(code);
  });

  test("يقبل فرق 30 ثانية، ويرفض الأقدم والمستعمل", () => {
    const now = 1_234_567_890_000;
    const step = totpStep(now);
    expect(matchTotp(SECRET, totpCode(SECRET, step - 1), null, now)).toBe(step - 1);
    expect(matchTotp(SECRET, totpCode(SECRET, step - 2), null, now)).toBeNull();
    expect(matchTotp(SECRET, totpCode(SECRET, step), step, now)).toBeNull();
  });
});

test("السر المشفر لا يُفتح بمفتاح آخر", () => {
  const stored = encryptSecret(SECRET, Buffer.alloc(32, 1));
  expect(stored).not.toContain(SECRET);
  expect(decryptSecret(stored, [Buffer.alloc(32, 1)])).toBe(SECRET);
  expect(() => decryptSecret(stored, [Buffer.alloc(32, 2)])).toThrow();
  // أثناء تبديل المفتاح: الجديد أولاً ثم القديم
  expect(decryptSecret(stored, [Buffer.alloc(32, 2), Buffer.alloc(32, 1)])).toBe(SECRET);
});

test("كلمة السر المؤقتة سهلة القراءة ولا تتكرر", () => {
  const made = new Set(Array.from({ length: 200 }, temporaryPassword));
  expect(made.size).toBe(200);
  for (const p of made) expect(p).toMatch(/^[a-z2-9]{4}-[a-z2-9]{4}-[a-z2-9]{4}$/);
});
