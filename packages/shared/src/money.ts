/**
 * الدفتر: كل حركة مال قيد مجموعه صفر. رصيد أي حساب مجموع أسطره، ولا يُكتب رقم باليد.
 * هنا الحسابات وما يكتبه كل حدث فيها، بلا قاعدة ولا سيرفر، فتُختبر الأمثلة كما في وثيقة المال.
 */

/** من يخص كل حساب. الفرع والشخص معاً للصندوق: نقد الفرع بعهدة موظف بعينه */
type Owner = "user" | "merchant" | "branch" | "box" | "company";

interface AccountRule {
  label: string;
  /** debit: الزيادة مدين. مال عندنا أو لنا أو كلفة. credit: مال علينا أو إيراد */
  side: "debit" | "credit";
  owner: Owner;
}

export const ACCOUNTS = {
  courier_cash: { label: "ذمة المندوب", side: "debit", owner: "user" },
  courier_commission: { label: "عمولة مستحقة", side: "credit", owner: "user" },
  cash_box: { label: "صندوق", side: "debit", owner: "box" },
  /** نقد القديم في فرع يعمل بالنظامين، حتى يُضم إلى صندوق صاحبه */
  old_cash: { label: "نقد النظام القديم", side: "debit", owner: "box" },
  bank: { label: "مصرف أو محفظة", side: "debit", owner: "company" },
  cash_in_transit: { label: "نقد في الطريق", side: "debit", owner: "user" },
  /** ما قبضته شركات التوصيل من زبائننا ولم تدفعه، بعد أجرتها. السالب لها علينا */
  carrier_due: { label: "شركات التوصيل", side: "debit", owner: "merchant" },
  /** ما بقي على التجار من سلفهم. منفصل عن مستحقهم */
  merchant_advance: { label: "سلف التجار", side: "debit", owner: "merchant" },
  merchant_due: { label: "مستحق التاجر", side: "credit", owner: "merchant" },
  difference: { label: "فروقات قيد التحقيق", side: "debit", owner: "user" },
  employee_debt: { label: "ذمة الموظف", side: "debit", owner: "user" },
  customer_deposit: { label: "أمانات الزبائن", side: "credit", owner: "branch" },
  fee_revenue: { label: "إيراد الأجور", side: "credit", owner: "branch" },
  commission_expense: { label: "عمولات المندوبين", side: "debit", owner: "branch" },
  difference_expense: { label: "فروقات تحملتها الشركة", side: "debit", owner: "branch" },
  carrier_expense: { label: "أجور شركات التوصيل", side: "debit", owner: "branch" },
  /** نصيب الشركاء من أجور شحنات تجارهم */
  partner_expense: { label: "عمولات الشركاء", side: "debit", owner: "branch" },
  operating_expense: { label: "مصروفات", side: "debit", owner: "branch" },
  compensation_expense: { label: "تعويضات", side: "debit", owner: "branch" },
  bad_debt_expense: { label: "ديون لا تُسترد", side: "debit", owner: "branch" },
  compensation_recovery: { label: "استرداد التعويضات", side: "credit", owner: "branch" },
  /** مقابل ما نُقل من النظام القديم. يزيد بما عندنا وينقص بما علينا، وليس ربحاً ولا خسارة */
  opening_balance: { label: "أرصدة افتتاحية", side: "credit", owner: "branch" },
} as const satisfies Record<string, AccountRule>;
export type AccountKind = keyof typeof ACCOUNTS;
export const ACCOUNT_KINDS = Object.keys(ACCOUNTS) as [AccountKind, ...AccountKind[]];

/** سطر في قيد. change زيادة الحساب بمعناه عند القارئ، والسالب نقصان */
export interface Line {
  account: AccountKind;
  change: number;
  userId?: string;
  merchantId?: number;
  branchId?: number | null;
}

/** كما يُحفظ: المدين موجب والدائن سالب، فمجموع كل قيد صفر */
export const signed = ({ account, change }: Pick<Line, "account" | "change">): number =>
  ACCOUNTS[account].side === "debit" ? change : -change;
/** الرصيد كما يقرؤه الناس */
export const balanceOf = (account: AccountKind, sum: number): number =>
  sum === 0 ? 0 : signed({ account, change: sum });

export const isBalanced = (lines: readonly Line[]): boolean =>
  lines.reduce((sum, line) => sum + signed(line), 0) === 0;

/** القيد المعاكس تماماً */
export const reversed = (lines: readonly Line[]): Line[] =>
  lines.map((line) => ({ ...line, change: -line.change }));

export const ENTRY_KINDS = {
  delivery: "تسليم",
  pickup_pay: "أجر استلام من تاجر",
  collected_extra: "زيادة قبضها المندوب لصاحبها",
  delivery_undone: "إلغاء تسليم قبل استلام النقد",
  delivery_cancelled: "إلغاء تسليم بعد استلام النقد",
  piece_taken_back: "رجعت قطعة بعد التسليم",
  return_fee: "أجرة راجع",
  return_paid: "أجرة دفعها زبون لم يستلم",
  return_paid_undone: "تصحيح أجرة زبون لم يستلم",
  courier_closing: "استلام نقد مندوب",
  shortage: "نقص قيد التحقيق",
  surplus: "زيادة محفوظة لصاحبها",
  shortage_by_company: "نقص تحملته الشركة",
  shortage_by_employee: "نقص تحمله الموظف",
  shortage_found: "نقص وُجد نقده",
  shortage_reopened: "نقص حُسم ثم وُجد نقده",
  deposit_kept: "أمانة صارت للشركة",
  deposit_reopened: "أمانة ظهر صاحبها",
  never_collected: "نقد لم يُقبض أصلاً",
  compensation_charged: "تعويض تحمله موظف",
  charge_relieved: "سقط عن موظف ما تحمله",
  charge_paid: "قسط من موظف",
  charge_refunded: "أُعيد لموظف ما دفعه",
  surplus_returned: "زيادة عادت لصاحبها",
  payout: "دفع لتاجر",
  payout_out: "خرج مال تاجر للتسليم",
  payout_back: "عاد مال تاجر إلى الصندوق",
  transfer_sent: "إرسال نقد",
  transfer_received: "استلام نقد",
  expense: "مصروف",
  compensation: "تعويض تاجر",
  fee_refund: "إعادة أجرة لتاجر",
  compensation_returned: "تاجر أعاد تعويضه",
  difference_returned: "تاجر أعاد فرق قطع استرجعها",
  goods_sold: "بيع بضاعة صارت للشركة",
  advance_paid: "صرف سلفة لتاجر",
  advance_repaid: "تسديد سلفة من مستحق التاجر",
  advance_cash: "تسديد سلفة نقداً",
  advance_written_off: "شطب سلفة لا تُسترد",
  opening: "رصيد افتتاحي",
  opening_cancelled: "إلغاء دفعة نقل",
  opening_corrected: "تصحيح رصيد افتتاحي",
  old_branch_cash: "نقد من عمل النظام القديم",
  old_cash_merged: "ضُم نقد القديم إلى الصندوق",
  box_check_undone: "تراجع عن جرد صندوق",
  carrier_return: "أجرة شركة توصيل عن راجع",
  carrier_charged: "شحنة ضاعت عند شركة توصيل",
  carrier_shared: "نصيب شركة توصيل من ثمن بضاعة بيعت",
  carrier_relieved: "سقط عن شركة توصيل ما ضاع عندها",
  carrier_difference: "فرق مبلغ مع شركة توصيل",
  carrier_settled: "تسوية مع شركة توصيل",
} as const;
export type EntryKind = keyof typeof ENTRY_KINDS;
export const ENTRY_KIND_CODES = Object.keys(ENTRY_KINDS) as [EntryKind, ...EntryKind[]];

/** أسطر حساب التاجر */
export const DUE_KINDS = [
  "delivery",
  "delivery_undone",
  "delivery_cancelled",
  "return_fee",
  /** بمبلغ صفر: الأجرة لنا من الزبون، ولا شيء على التاجر */
  "return_paid",
  "compensation",
  "fee_refund",
  "compensation_returned",
  "difference_returned",
  "advance_repaid",
  "opening",
  "carrier_settled",
  /** نصيب الشريك من أجرة شحنة لتاجره، في حساب الشريك. السالب تسليم أُلغي بعد أن دُفع */
  "partner_commission",
] as const;
export type DueKind = (typeof DUE_KINDS)[number];

/** رصيد قديم متوقف: لم تتأكد منه الإدارة، أو لم يجب التاجر، أو عن شحنة لم تنته بعد */
export const OPENING_WAITS = ["office", "merchant", "shipment"] as const;
export type OpeningWait = (typeof OPENING_WAITS)[number];

export interface Delivery {
  merchantId: number;
  /** الفرع الذي سلّمها */
  branchId: number;
  courierId: string;
  /** ما قبضه المندوب من الزبون */
  cash: number;
  fee: number;
  /** ما يستحقه المندوب عنها. صفر لمن يعمل براتب */
  commission: number;
}

/** قيد جاهز للكتابة */
export interface PostedLines {
  kind: EntryKind;
  lines: Line[];
}

const present = (lines: Line[]): Line[] => lines.filter(({ change }) => change !== 0);

/** الأجرة كلها إيراد للشركة، والباقي للتاجر. الأجرة المدفوعة مسبقاً تنقص مستحقه */
export const deliveryLines = (d: Delivery): Line[] =>
  present([
    { account: "courier_cash", userId: d.courierId, change: d.cash },
    { account: "merchant_due", merchantId: d.merchantId, change: d.cash - d.fee },
    { account: "fee_revenue", branchId: d.branchId, change: d.fee },
    { account: "commission_expense", branchId: d.branchId, change: d.commission },
    { account: "courier_commission", userId: d.courierId, change: d.commission },
  ]);

/** أجر المندوب عن استلام شحنات من تاجر. يُضاف إلى عمولته، فيأخذه حيث يأخذها */
export const pickupPayLines = (branchId: number, courierId: string, pay: number): Line[] => [
  { account: "commission_expense", branchId, change: pay },
  { account: "courier_commission", userId: courierId, change: pay },
];

/** رفضها الزبون ودفع أجرة التوصيل: على المندوب ما قبضه، وهو أجرتنا كلها. بلا عمولة، فلا تسليم */
export const returnPaidLines = (
  { courierId, branchId }: Pick<Delivery, "courierId" | "branchId">,
  paid: number,
): Line[] => [
  { account: "courier_cash", userId: courierId, change: paid },
  { account: "fee_revenue", branchId, change: paid },
];

export interface CarrierDelivery
  extends Pick<Delivery, "merchantId" | "branchId" | "cash" | "fee"> {
  /** حساب الشركة عندنا */
  carrierId: number;
  /** أجرتها عن هذه الشحنة، تأخذها مما قبضته */
  carrierFee: number;
}
/** سلّمتها شركة توصيل: عليها ما قبضته بعد أجرتها، وللتاجر حقه كأن مندوبنا سلّمها */
export const carrierDeliveryLines = (d: CarrierDelivery): Line[] =>
  present([
    { account: "carrier_due", merchantId: d.carrierId, change: d.cash - d.carrierFee },
    { account: "carrier_expense", branchId: d.branchId, change: d.carrierFee },
    { account: "merchant_due", merchantId: d.merchantId, change: d.cash - d.fee },
    { account: "fee_revenue", branchId: d.branchId, change: d.fee },
  ]);

/** نصيب الشريك من أجرتنا. يُضاف إلى قيد التسليم نفسه، فلا يبقى أحدهما بلا الآخر */
export const partnerLines = (partnerId: number, branchId: number, commission: number): Line[] => [
  { account: "partner_expense", branchId, change: commission },
  { account: "merchant_due", merchantId: partnerId, change: commission },
];

/** ت8 أ: قبض المبلغ القديم بعد أن خُفّض وهو لا يعلم. الزيادة على ذمته حتى يسلّمها، وهي للزبون */
export const extraCollectedLines = (branchId: number, courierId: string, extra: number): Line[] => [
  { account: "courier_cash", userId: courierId, change: extra },
  { account: "customer_deposit", branchId, change: extra },
];

/** ت12: النقد الذي سُجل يصير أمانة حتى يُعرف من دفعه. commission عمولة لم تُدفع بعد، ت13 */
export const cancelledDeliveryLines = (d: Delivery): Line[] =>
  present([
    { account: "merchant_due", merchantId: d.merchantId, change: d.fee - d.cash },
    { account: "fee_revenue", branchId: d.branchId, change: -d.fee },
    { account: "customer_deposit", branchId: d.branchId, change: d.cash },
    { account: "commission_expense", branchId: d.branchId, change: -d.commission },
    { account: "courier_commission", userId: d.courierId, change: -d.commission },
  ]);

/** من يعيد للزبون ثمن قطعة رجعت: المندوب من نقد لم يُعدّ، أو الفرع بعد أن وصل صندوقه */
export const REFUNDERS = ["courier", "branch"] as const;
export type Refunder = (typeof REFUNDERS)[number];
/** عكس ما قُبض عن القطعة وحدها. الأجرة والعمولة تبقيان، فالتوصيل تم. وعند الفرع أمانة حتى يستلمها الزبون */
export const pieceRefundLines = (
  { merchantId, courierId, branchId }: Pick<Delivery, "merchantId" | "courierId" | "branchId">,
  refund: number,
  by: Refunder,
): Line[] => [
  { account: "merchant_due", merchantId, change: -refund },
  by === "courier"
    ? { account: "courier_cash", userId: courierId, change: -refund }
    : { account: "customer_deposit", branchId, change: refund },
];

/** ت1 مصروف على الفرع، وت5 أجرة تعود من الإيراد. السالب ت6: وُجدت واسترجعها التاجر */
export const compensationLines = (
  branchId: number,
  merchantId: number,
  amount: number,
  isFee: boolean,
): Line[] => [
  { account: "merchant_due", merchantId, change: amount },
  isFee
    ? { account: "fee_revenue", branchId, change: -amount }
    : { account: "compensation_expense", branchId, change: amount },
];

/** صندوق موظف. الفرع null لصندوق الإدارة العامة */
export interface Box {
  branchId: number | null;
  userId: string;
}
const boxAccount = (box: Box) => ({ account: "cash_box", ...box }) as const;
export const boxLine = (box: Box, change: number): Line => ({ ...boxAccount(box), change });

/** نقداً في صندوق من استلمه، أو من مستحق التاجر */
export type RepaidFrom = { box: Box } | { merchantId: number };
const repaidLine = (from: RepaidFrom, amount: number): Line =>
  "box" in from
    ? boxLine(from.box, amount)
    : { account: "merchant_due", merchantId: from.merchantId, change: -amount };

/** ت6: وُجدت واسترجعها التاجر، فيعيد تعويضه */
export const compensationReturnedLines = (
  from: RepaidFrom,
  branchId: number,
  amount: number,
): Line[] => [
  repaidLine(from, amount),
  { account: "compensation_expense", branchId, change: -amount },
];

/** ت6 ب: استرجع قطعاً باقية من تسليم جزئي، فيعيد الفرق الذي دفعناه وحده */
export const differenceReturnedLines = (
  from: RepaidFrom,
  branchId: number,
  amount: number,
): Line[] => [
  repaidLine(from, amount),
  { account: "difference_expense", branchId, change: -amount },
];

/** ت11: ثمنها باسم الفرع الذي حمل مصروفها */
export const goodsSaleLines = (box: Box, branchId: number, price: number): Line[] => [
  boxLine(box, price),
  { account: "compensation_recovery", branchId, change: price },
];

export interface CourierClosing {
  courierId: string;
  branchId: number;
  box: Box;
  /** ما بذمته حسب القيود */
  owed: number;
  /** ما يُخصم له من نقده الآن */
  commission: number;
  counted: number;
}

/** ما يجب أن يسلّمه نقداً. العمولة لا تزيد على ما بذمته، والباقي منها يبقى مستحقاً له */
export const commissionNow = (owed: number, commission: number): number =>
  Math.max(0, Math.min(owed, commission));

/** قيد الإقفال، ومعه النقص ت9 أو الزيادة ت8. بعده تصير ذمة المندوب صفراً دائماً */
export function closingEntries(c: CourierClosing): PostedLines[] {
  const difference = c.counted - (c.owed - c.commission);
  const courier = { account: "courier_cash", userId: c.courierId } as const;
  const entries: PostedLines[] = [
    {
      kind: "courier_closing",
      lines: present([
        boxLine(c.box, Math.min(c.counted, c.owed - c.commission)),
        { account: "courier_commission", userId: c.courierId, change: -c.commission },
        { ...courier, change: -(Math.min(c.counted, c.owed - c.commission) + c.commission) },
      ]),
    },
  ];
  if (difference < 0) entries.push(shortageOf(c.courierId, courier, -difference));
  if (difference > 0) entries.push(surplusOf(c.branchId, c.box, difference));
  return entries.filter(({ lines }) => lines.length > 0);
}

/** ت9: ينقص مما كان بعهدته، ويبقى باسمه حتى القرار */
export const shortageOf = (
  userId: string,
  from: Omit<Line, "change">,
  amount: number,
): PostedLines => ({
  kind: "shortage",
  lines: [
    { account: "difference", userId, change: amount },
    { ...from, change: -amount },
  ],
});
/** ت8: زيادة وصلت الصندوق، محفوظة حتى يُعرف صاحبها */
export const surplusOf = (branchId: number | null, box: Box, amount: number): PostedLines => ({
  kind: "surplus",
  lines: [boxLine(box, amount), { account: "customer_deposit", branchId, change: amount }],
});

/** ما يخرج من الصندوق إلى الطريق باسم المرسل، ومعه ما نقص عن المطلوب أو زاد على الصندوق */
export interface Sending {
  branchId: number;
  senderId: string;
  box: Box;
  /** رصيد صندوقه حسب القيود */
  inBox: number;
  required: number;
  counted: number;
}
export function sendingEntries(s: Sending): PostedLines[] {
  const entries: PostedLines[] = [];
  const surplus = s.counted - s.inBox;
  if (surplus > 0) entries.push(surplusOf(s.branchId, s.box, surplus));
  if (s.counted < s.required) {
    entries.push(shortageOf(s.senderId, boxAccount(s.box), s.required - s.counted));
  }
  if (s.counted > 0) {
    entries.push({
      kind: "transfer_sent",
      lines: [
        { account: "cash_in_transit", userId: s.senderId, change: s.counted },
        boxLine(s.box, -s.counted),
      ],
    });
  }
  return entries;
}

/** بعد العدّ عند المستلم لا يبقى شيء في الطريق: ما نقص على المرسل، وما زاد أمانة */
export interface Receiving {
  branchId: number;
  senderId: string;
  box: Box;
  sent: number;
  counted: number;
}
export function receivingEntries(r: Receiving): PostedLines[] {
  const onTheWay = { account: "cash_in_transit", userId: r.senderId } as const;
  const arrived = Math.min(r.sent, r.counted);
  const entries: PostedLines[] = [];
  if (arrived > 0) {
    entries.push({
      kind: "transfer_received",
      lines: [boxLine(r.box, arrived), { ...onTheWay, change: -arrived }],
    });
  }
  if (r.counted < r.sent) entries.push(shortageOf(r.senderId, onTheWay, r.sent - r.counted));
  if (r.counted > r.sent) entries.push(surplusOf(r.branchId, r.box, r.counted - r.sent));
  return entries;
}

/** جرد الصندوق: يصير رصيده ما عُدّ فعلاً، والفرق باسم صاحبه أو أمانة */
export function boxCheckEntries(box: Box, expected: number, counted: number): PostedLines[] {
  if (counted > expected) return [surplusOf(box.branchId, box, counted - expected)];
  if (counted === expected) return [];
  return [shortageOf(box.userId, boxAccount(box), expected - counted)];
}
