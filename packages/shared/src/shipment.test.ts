import { describe, expect, test } from "vitest";
import {
  availableOperations,
  DEFAULT_ROLES,
  DELIVERED_STATUSES,
  FINAL_STATUSES,
  isShipmentNumber,
  maskPhone,
  OPERATION_CODES,
  partNumber,
  refusal,
  type ShipmentState,
  shipmentNumber,
} from "./index.ts";

const NAJAF = 1;
const BASRA = 2;
const MOSUL = 3;
/** بلا فروع: نطاقه الشركة كلها */
const at = (role: string, ...branchIds: number[]) => ({
  id: "me",
  permissions: DEFAULT_ROLES.find((r) => r.key === role)?.permissions ?? [],
  branchIds: branchIds.length > 0 ? branchIds : null,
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
  carrierId: null,
  returnDecidedAt: null,
  keepExtendedAt: null,
  offHoursAt: null,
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
  test("الهاتف ليس رقم شحنة، ولو صحت خانة تحققه", () => {
    for (const phone of ["07701230004", "7701230004", "9647701230004"]) {
      for (let last = 0; last < 10; last++) {
        expect(isShipmentNumber(phone.slice(0, -1) + last)).toBe(false);
      }
    }
  });
  test("ما رجع من شحنة يحمل رقمها، والخطأ في الأصل يُكشف فيه أيضاً", () => {
    const number = shipmentNumber(97);
    expect(isShipmentNumber(partNumber(number, 1))).toBe(true);
    expect(
      isShipmentNumber(
        partNumber(
          number.replace(/.$/, (d) => `${9 - Number(d)}`),
          1,
        ),
      ),
    ).toBe(false);
    for (const wrong of ["-R0", "-R", "-r1", "-R1x"]) {
      expect(isShipmentNumber(number + wrong)).toBe(false);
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
    ["المدقق لا يفعل شيئاً", ["cancel", at("auditor"), parcel()], "not_your_role"],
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
    [
      "مدير إقليم المصدر لا يعلن فقدان شحنة صارت في إقليم آخر",
      ["declare_lost", at("region_manager", NAJAF, MOSUL), parcel({ currentBranchId: BASRA })],
      "other_branch",
    ],
    [
      "ومدير الإقليم الذي هي فيه يعلنه",
      ["declare_lost", at("region_manager", BASRA, MOSUL), parcel({ currentBranchId: BASRA })],
      null,
    ],
    [
      "والإدارة العامة تعمل في كل الفروع",
      ["declare_lost", at("hq_admin"), parcel({ currentBranchId: BASRA })],
      null,
    ],
  ];
  test.each(cases)("%s", (_, args, expected) => {
    expect(refusal(...args)).toBe(expected);
  });

  test("الحالة النهائية لا يخرج منها إلا تصحيح التسليم", () => {
    const manager = at("branch_manager", NAJAF);
    for (const status of FINAL_STATUSES) {
      const isDelivered = DELIVERED_STATUSES.some((one) => one === status);
      expect(availableOperations(manager, parcel({ status }))).toEqual(
        isDelivered ? ["correct_delivery", "cancel_delivery"] : [],
      );
    }
    for (const role of ["merchant", "partner", "auditor", "accountant"]) {
      expect(OPERATION_CODES.filter((op) => !refusal(op, at(role), parcel()))).toEqual([]);
    }
  });
});

test("إخفاء الهاتف", () => {
  expect(maskPhone("07701234567")).toBe("0770•••4567");
  expect(maskPhone("1234")).toBe("••••");
});
