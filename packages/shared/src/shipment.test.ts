import { describe, expect, test } from "vitest";
import {
  availableOperations,
  DEFAULT_ROLES,
  FINAL_STATUSES,
  isShipmentNumber,
  maskPhone,
  OPERATION_CODES,
  refusal,
  type ShipmentState,
  shipmentNumber,
} from "./index.ts";

const NAJAF = 1;
const BASRA = 2;
const at = (role: string, branchId: number | null, id = "me") => ({
  id,
  permissions: DEFAULT_ROLES.find((r) => r.key === role)?.permissions ?? [],
  scope: branchId ? ("branch" as const) : ("company" as const),
  regionId: null,
  branchId,
});
const parcel = (over: Partial<ShipmentState> = {}): ShipmentState => ({
  status: "at_warehouse",
  direction: "forward",
  originBranchId: NAJAF,
  destinationBranchId: BASRA,
  currentBranchId: NAJAF,
  nextBranchId: null,
  holderType: "branch",
  holderUserId: null,
  ...over,
});

describe("رقم الشحنة", () => {
  test("يكشف كل خطأ في رقم واحد وكل تبديل بين متجاورين", () => {
    for (const sequence of [1, 97, 45_678, 12_345_678]) {
      const number = shipmentNumber(sequence);
      expect(number).toHaveLength(10);
      expect(isShipmentNumber(number)).toBe(true);
      for (let i = 0; i < number.length; i++) {
        for (let d = 0; d < 10; d++) {
          const wrong = number.slice(0, i) + d + number.slice(i + 1);
          expect(isShipmentNumber(wrong)).toBe(wrong === number);
        }
        const swapped = [...number];
        [swapped[i], swapped[i + 1]] = [swapped[i + 1] ?? "", swapped[i] ?? ""];
        const text = swapped.join("");
        if (text !== number) expect(isShipmentNumber(text)).toBe(false);
      }
    }
  });
});

describe("من يفعل ماذا ومتى", () => {
  const cases: [string, Parameters<typeof refusal>, ReturnType<typeof refusal>][] = [
    ["ليست وجهتها هنا", ["go_out", at("courier", NAJAF), parcel()], "not_there_yet"],
    ["تحتاج نقلاً", ["load_transfer", at("courier", NAJAF), parcel()], null],
    [
      "وصلت، فتخرج للتوصيل",
      ["go_out", at("courier", BASRA), parcel({ currentBranchId: BASRA })],
      null,
    ],
    [
      "بلا منطقة",
      ["load_transfer", at("courier", NAJAF), parcel({ destinationBranchId: null })],
      "needs_area",
    ],
    [
      "وصول إلى فرع لم تُرسل إليه",
      ["arrive", at("operations", NAJAF), parcel({ status: "in_transit", nextBranchId: BASRA })],
      "other_branch",
    ],
    [
      "مندوب لا يسلّم شحنة غيره",
      ["deliver", at("courier", BASRA), parcel({ status: "out_for_delivery", holderUserId: "x" })],
      "not_holder",
    ],
    ["المحاسب لا يغير حالة", ["warehouse_in", at("accountant", NAJAF), parcel()], "not_your_role"],
    ["المدقق لا يفعل شيئاً", ["cancel", at("auditor", null), parcel()], "not_your_role"],
    [
      "الراجع لا يخرج لزبون",
      ["go_out", at("courier", BASRA), parcel({ direction: "return", currentBranchId: BASRA })],
      "wrong_direction",
    ],
    [
      "الراجع لا يُسلَّم للتاجر قبل وصوله فرعه",
      ["return_to_merchant", at("operations", BASRA), parcel({ direction: "return" })],
      "other_branch",
    ],
  ];
  test.each(cases)("%s", (_, args, expected) => {
    expect(refusal(...args)).toBe(expected);
  });

  test("الحالة النهائية لا يخرج منها إلا تصحيح التسليم", () => {
    const manager = at("branch_manager", NAJAF);
    for (const status of FINAL_STATUSES) {
      expect(availableOperations(manager, parcel({ status }))).toEqual(
        status === "delivered" ? ["correct_delivery"] : [],
      );
    }
    for (const role of ["merchant", "partner", "auditor", "accountant"]) {
      expect(OPERATION_CODES.filter((op) => !refusal(op, at(role, null), parcel()))).toEqual([]);
    }
  });
});

test("إخفاء الهاتف", () => {
  expect(maskPhone("07701234567")).toBe("0770•••4567");
  expect(maskPhone("1234")).toBe("••••");
});
