import { describe, expect, test } from "vitest";
import { GOVERNORATE_CODES, GOVERNORATES } from "./governorates.ts";
import { areaWritten, governorateNamed } from "./written-place.ts";

describe("المحافظة", () => {
  test("باسمها العربي ورمزها، كلها", () => {
    for (const code of GOVERNORATE_CODES) {
      expect(governorateNamed(GOVERNORATES[code])).toBe(code);
      expect(governorateNamed(code)).toBe(code);
    }
  });
  test.each([
    ["محافظة النجف", "najaf"],
    ["نجف", "najaf"],
    ["Al-Najaf", "najaf"],
    ["اربيل", "erbil"],
    ["صلاح  الدين", "salahaddin"],
    ["الموصل", "nineveh"],
    ["الناصرية", "dhiqar"],
    ["Basrah", "basra"],
    ["Dhi Qar", "dhiqar"],
    ["دمشق", null],
    ["", null],
  ])("%s", (written, code) => expect(governorateNamed(written)).toBe(code));
});

describe("المنطقة", () => {
  const areas = [
    { id: 1, governorate: "najaf", name: "حي السعد" },
    { id: 2, governorate: "najaf", name: "حي الحسين" },
    { id: 3, governorate: "najaf", name: "حي الحسين الجديد" },
    { id: 4, governorate: "karbala", name: "حي السعد" },
  ] as const;
  test.each([
    ["حي السعد، قرب المدرسة", 1],
    ["النجف - حي السعد - شارع 20", 1],
    ["حي السعد شارع المدارس", 1],
    ["حي الحسين الجديد، قرب الجامع", 3],
    ["قرب حي السعد", null],
    ["حي السعدون", null],
    ["حي السعد، حي الحسين", null],
    ["الكوفة", null],
  ])("%s", (written, id) => expect(areaWritten(written, "najaf", areas)).toBe(id));
});
