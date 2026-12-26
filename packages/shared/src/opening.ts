/**
 * نقل فرع من النظام القديم: ما يُكتب في الدفتر عن كل رصيد، ومتى تصح أرقامه.
 * كل قيد يقابله «أرصدة افتتاحية» للفرع نفسه، أو للإدارة العامة إذا كان الفرع null.
 */

import type { Permission } from "./access.ts";
import type { Box, Line, OpeningWait, PostedLines } from "./money.ts";

/** لكل من له يد في نقل فرع: يرى الدفعة وكشوف تجارها */
export const OPENING_STAFF: [Permission, ...Permission[]] = [
  "openings.prepare",
  "openings.sign",
  "openings.check",
  "openings.approve",
];

type Side = Pick<Line, "branchId">;
const against = (branchId: number | null, change: number): Line => ({
  account: "opening_balance",
  branchId,
  change,
});
const opening = (lines: Line[]): PostedLines => ({
  kind: "opening",
  lines: lines.filter(({ change }) => change !== 0),
});

/** net موجب لما له عندنا، وسالب لما عليه */
export const openingDue = (branchId: number, merchantId: number, net: number): PostedLines =>
  opening([{ account: "merchant_due", merchantId, change: net }, against(branchId, -net)]);

/** صندوقه، أو درج القديم وحده في فرع يعمل بالنظامين */
export interface OpeningDrawer extends Box {
  account: "cash_box" | "old_cash";
}
/** المعدود يدخل الصندوق. وفرقه عن الدفتر القديم باسم صاحبه، أو أمانة حتى يُعرف صاحبها */
export function openingBox(box: OpeningDrawer, counted: number, booked: number): PostedLines[] {
  const { branchId, userId } = box;
  const entries = [
    opening([
      { ...box, change: Math.min(counted, booked) },
      { account: "difference", userId, change: Math.max(0, booked - counted) },
      against(branchId, booked),
    ]),
  ];
  const surplus = counted - booked;
  if (surplus > 0) {
    entries.push({
      kind: "surplus",
      lines: [
        { ...box, change: surplus },
        { account: "customer_deposit", branchId, change: surplus },
      ],
    });
  }
  return entries.filter(({ lines }) => lines.length > 0);
}

/** مندوب لم يُقفل قبل النقل: ما بذمته فرق باسمه، وعمولته تبقى له */
export const openingCourier = (
  branchId: number,
  userId: string,
  { owed, commission }: { owed: number; commission: number },
): PostedLines =>
  opening([
    { account: "difference", userId, change: owed },
    { account: "courier_commission", userId, change: commission },
    against(branchId, owed - commission),
  ]);

/** سلفة أو قسط ضرر وقّع عليه الموظف */
export const openingDebt = (branchId: number | null, userId: string, amount: number) =>
  opening([{ account: "employee_debt", userId, change: amount }, against(branchId, amount)]);

/** نقد الإدارة ومصرفها، وما يصلها من فرع لم ينتقل. السالب خرج منها إليه */
export const officeCash = (
  to: { account: "bank" } | (Side & { account: "cash_box"; userId: string }),
  change: number,
): Line[] => [{ ...to, change }, against(null, change)];

/** ما يُكتب إذا تبيّن أن رصيده أكثر أو أقل مما نُقل */
export const correctedDue = (
  branchId: number,
  merchantId: number,
  change: number,
): PostedLines => ({
  kind: "opening_corrected",
  lines: openingDue(branchId, merchantId, change).lines,
});

/**
 * الملف يقول سُلّمت وهي في المخزن. حق التاجر يعود، ونقدها إما موجود فهو أمانة لمن دفعه،
 * أو هو سبب نقص الصندوق فيسقط عن صاحبه.
 */
export const neverDelivered = (
  branchId: number,
  merchantId: number,
  {
    cash,
    fee,
    missing,
    boxOwnerId,
  }: { cash: number; fee: number; missing: number; boxOwnerId: string },
): PostedLines => ({
  kind: "opening_corrected",
  lines: [
    { account: "merchant_due" as const, merchantId, change: fee - cash },
    { account: "difference" as const, userId: boxOwnerId, change: -missing },
    { account: "customer_deposit" as const, branchId, change: cash - missing },
    against(branchId, -fee),
  ].filter(({ change }) => change !== 0),
});

/** أكثر ما يغيب عن المسح قبل أن تقرر الإدارة كتابة أن يكمل النقل */
export const MOST_MISSING = { share: 0.02, count: 20 };
export const isTooManyMissing = (missing: number, inFile: number): boolean =>
  missing > MOST_MISSING.count || missing > inFile * MOST_MISSING.share;

export const OFFICE_NUMBERS = {
  merchants: "ما لتجار الفرع ناقص ما عليهم",
  held: "مال تجار الفرع الموجود عند الإدارة",
} as const;
export type OfficeNumber = keyof typeof OFFICE_NUMBERS;

/**
 * الحساب المقابل يجعل المجموع صفراً ولو كان الملف مزوراً، فتُقارن الدفعة بسجلات الإدارة.
 * debts ديون الموظفين: ليست من مال التجار، فلا تدخل فيما عند الإدارة.
 */
export function officeGaps(
  batch: { merchants: number; opening: number; debts: number },
  office: Record<OfficeNumber, number>,
): { code: OfficeNumber; batch: number; office: number }[] {
  const held = 0 - (batch.opening - batch.debts);
  return [
    { code: "merchants" as const, batch: batch.merchants, office: office.merchants },
    { code: "held" as const, batch: held, office: office.held },
  ].filter((gap) => gap.batch !== gap.office);
}

/** سطر في حساب التاجر القديم، وما نعرفه عن شحنته إذا لا تزال مفتوحة */
export interface OpeningLine {
  cash: number;
  fee: number;
  net: number;
  hasNumber: boolean;
  isSigned: boolean;
  openNet: number | null;
}
/** سبب رفض السطر، أو null إذا صح */
export function openingLineProblem(line: OpeningLine): string | null {
  const { cash, fee, net, openNet, hasNumber, isSigned } = line;
  if (net === 0) return "الصافي صفر، فلا حاجة للسطر";
  if (openNet !== null) {
    if (net > 0) return "شحنتها لا تزال مفتوحة، فلا يستحق عنها شيئاً بعد";
    if (-net !== openNet) return `دُفعت قبل تسليمها، فيجب أن يساوي الخصم صافيها ${openNet}`;
    // تدخل شحنتها ويقف مالها عند التسليم إلى أن يُعرف
    if (!isSigned) return "قبضها التاجر ولم يوقّع. اكتبها في قائمة الخلاف";
    return null;
  }
  if (hasNumber && net !== cash - fee) return "الصافي لا يساوي المبلغ ناقص الأجرة";
  if (!hasNumber && !isSigned) return "رصيد ليس عن شحنة، فيلزمه توقيع التاجر";
  if (net < 0 && !isSigned) return "خصم لم يوقّعه التاجر. اكتبه في قائمة الخلاف";
  return null;
}

/**
 * ماذا ينتظر كل سطر قديم. السالب والموجب يلتقيان أولاً: لا يُخصم من مال شحناته الجديدة
 * إلا إذا كان مجموع القديم عليه.
 */
export function openingWait(
  sum: number,
  { isConfirmed, hasAnswered }: { isConfirmed: boolean; hasAnswered: boolean },
): OpeningWait | null {
  if (sum < 0) return null;
  if (!isConfirmed) return "office";
  return hasAnswered ? null : "merchant";
}
