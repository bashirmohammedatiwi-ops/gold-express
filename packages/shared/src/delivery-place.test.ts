import { describe, expect, test } from "vitest";
import { isPlaceProven, metersBetween } from "./delivery-place.ts";

const HOME = { lat: 32.02, lng: 44.33 };

describe("مكان التسليم", () => {
  test("المسافة بالأمتار", () => {
    expect(metersBetween(HOME, HOME)).toBe(0);
    // جزء من ألف من درجة العرض 111 متراً في كل مكان، ودرجة الطول أقصر منها هنا
    expect(metersBetween(HOME, { ...HOME, lat: 32.021 })).toBe(111);
    expect(metersBetween(HOME, { ...HOME, lng: 44.331 })).toBe(94);
  });

  test.each<[string, typeof HOME | null, number | null, boolean, boolean]>([
    ["بلا موقع لا يكفي، ولو كُتب الرمز", null, null, true, false],
    ["زبون لا نعرف مكانه: يثبته رمزه", HOME, null, true, true],
    ["زبون لا نعرف مكانه: لا تكفي الصورة", HOME, null, false, false],
    ["عند عنوانه المعروف", HOME, 300, false, true],
    ["بعيد عنه، ولو كُتب الرمز", HOME, 301, true, false],
  ])("%s", (_name, place, meters, hasCode, enough) => {
    expect(isPlaceProven({ place, meters, hasCode }, 300)).toBe(enough);
  });
});
