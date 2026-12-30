import type { CourierRow } from "@dahab/shared";
import { expect, test, vi } from "vitest";
import { candidateReader } from "./dispatch.service.ts";

function courier(id: string, priority: number | null | undefined, planned = 0): CourierRow {
  const areas: CourierRow["areas"] = Array.from({ length: 9 }, (_, i) => ({
    id: i + 1,
    name: String(i + 1),
    priority: i + 1,
  }));
  if (priority !== undefined) areas.push({ id: 10, name: "العشار", priority });
  return {
    courierId: id,
    courierName: id,
    main: null,
    branchName: "البصرة",
    isActive: true,
    state: "not_started",
    day: null,
    onLeave: false,
    leavesNext: false,
    held: 3,
    heldValue: 0,
    kept: 0,
    heldLong: 0,
    longHours: 24,
    mustReturn: 1,
    ages: [],
    planned,
    load: 12,
    ownLoad: null,
    areas,
  };
}

test.each([1, 12])("ترتيب الاقتراح وحد النقد مع %i مجموعة", (groups) => {
  const people = [
    courier("لا يعرف", undefined),
    courier("تعادل أول", null, 1),
    courier("نقد", 1),
    courier("ثان", 2, 4),
    courier("أول", 1, 5),
    courier("بلا ترتيب", null),
    courier("تعادل ثان", null, 1),
    courier("حمولة", 1, 10),
  ];
  const cash = { of: vi.fn((id: string) => (id === "نقد" ? 0 : 5000)), take: vi.fn() };
  const rank = candidateReader(people, cash, groups);
  const result = rank(10, 5000);
  expect(result.map((row) => row.courierId)).toEqual([
    "أول",
    "ثان",
    "بلا ترتيب",
    "تعادل أول",
    "تعادل ثان",
    "لا يعرف",
    "نقد",
    "حمولة",
  ]);
  expect(result[2]).toMatchObject({ knowsArea: true, priority: null, room: 10 });
  expect(result[5]).toMatchObject({ knowsArea: false, priority: null });
  expect(result[6]).toMatchObject({ cashFull: true, room: 10 });
  expect(result[7]).toMatchObject({ cashFull: false, room: 0 });
  expect(rank(10, 0)[0]?.courierId).toBe("نقد");
  expect(rank(11, 5001).every((row) => !row.knowsArea && row.cashFull)).toBe(true);
  expect(cash.of).toHaveBeenCalledTimes(people.length);
  expect(cash.take).not.toHaveBeenCalled();
});
