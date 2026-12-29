/** يوم المندوب: قائمته في الصباح، وما بقي معه في الإقفال. وتوزيع الشحنات عليه */
import { z } from "zod";
import { courierRates, MOST_PAY } from "../courier-pay.ts";
import { RETURN_REASON_CODES } from "../custody.ts";
import { FAILURE_REASON_CODES } from "../shipment.ts";
import { ZONE_CODES } from "./areas.ts";
import { amount, id, idText, optionalText } from "./fields.ts";

export const courierParam = z.object({ courierId: z.uuid() });

export const DAY_STATES = ["not_started", "working", "closed"] as const;
export type DayState = (typeof DAY_STATES)[number];
export const DAY_STATE_LABELS: Record<DayState, string> = {
  not_started: "لم يوافق على قائمته",
  working: "يعمل الآن",
  closed: "انتهى يومه",
};

/** ما ينقص الشحنة حتى يُقفل يوم المندوب */
export const CLOSING_NEEDS = {
  result: "بلا نتيجة اليوم",
  return: "تعود إلى المخزن",
  scan: "تُمسح أمام الشاهد",
} as const;
export type ClosingNeed = keyof typeof CLOSING_NEEDS;
export const CLOSING_NEED_CODES = Object.keys(CLOSING_NEEDS) as [ClosingNeed, ...ClosingNeed[]];

export const heldShipmentSchema = z.object({
  number: z.string(),
  recipientName: z.string().nullable(),
  areaName: z.string().nullable(),
  address: z.string(),
  codAmount: z.number().int(),
  /** ما نعوضه إذا ضاعت */
  value: z.number().int(),
  failureReason: z.enum(FAILURE_REASON_CODES).nullable(),
  reasonText: z.string().nullable(),
  postponedTo: z.string().nullable(),
  /** آخر موعد يُقبل لها، أو null إذا انتهت أيام تأجيلها */
  postponeUntil: z.string().nullable(),
  attempts: z.number().int(),
  /** ترتيب اليوم من أيام بقائها معه */
  dayNumber: z.number().int(),
  isExtended: z.boolean(),
  onTodayList: z.boolean(),
  /** سبب عودتها في إقفال اليوم، أو null إذا جاز بقاؤها */
  mustReturn: z.enum(RETURN_REASON_CODES).nullable(),
  /** مُسحت في إقفال اليوم أمام شاهد */
  isKept: z.boolean(),
  /** مسحها المندوب بهاتفه، ويؤكدها الشاهد عند الإقفال */
  isShown: z.boolean(),
  /** بُلّغ عن فقدانها وما زال البحث جارياً */
  isMissing: z.boolean(),
  needs: z.enum(CLOSING_NEED_CODES).nullable(),
});
export type HeldShipmentRow = z.infer<typeof heldShipmentSchema>;

/** ما يسجله المندوب عند الزبون. الباقي يُسجل أمام موظف */
export const COURIER_RESULTS = ["deliver", "fail_attempt", "postpone", "not_reached"] as const;
export type CourierResult = (typeof COURIER_RESULTS)[number];

/** نتيجة وصلت من هاتف المندوب ولم تقبلها حال الشحنة */
export const unplacedResultSchema = z.object({
  id,
  number: z.string(),
  result: z.enum(COURIER_RESULTS),
  collected: z.number().int().nullable(),
  happenedAt: z.string(),
  receivedAt: z.string(),
  message: z.string(),
});
export type UnplacedResult = z.infer<typeof unplacedResultSchema>;
export const unplacedParam = z.object({ courierId: z.uuid(), id: z.coerce.number().int() });
export const settleUnplacedBody = z.object({ note: optionalText(400) });

/** من يحمل نقده وعمولته: ما يقبضه على مندوبه الرئيسي، ويُعدّ معه */
const mainCourier = z.object({ id: z.uuid(), name: z.string() }).nullable();

export const courierDaySchema = z.object({
  courierId: z.uuid(),
  courierName: z.string(),
  main: mainCourier,
  /** من تحته، ويوم كل منهم. لا يُعدّ نقده قبل أن تنتهي أيامهم */
  team: z.array(
    z.object({ courierId: z.uuid(), courierName: z.string(), state: z.enum(DAY_STATES) }),
  ),
  branchId: id,
  branchName: z.string(),
  /** اليوم الذي يُقفل: اليوم، أو يوم سابق بقي مفتوحاً */
  day: z.string(),
  state: z.enum(DAY_STATES),
  /** ما ينتظر موافقته الآن: الجديد الذي مُسح له، والباقي معه وحل موعده */
  offer: z.object({ fresh: z.number().int(), kept: z.number().int(), amount: z.number().int() }),
  acceptedAt: z.string().nullable(),
  acceptedCount: z.number().int().nullable(),
  acceptedAmount: z.number().int().nullable(),
  closedAt: z.string().nullable(),
  witnessName: z.string().nullable(),
  /** يُقفل اليوم الآن؟ أو ما الذي ينقصه */
  blockers: z.object({
    result: z.number().int(),
    return: z.number().int(),
    scan: z.number().int(),
    unplaced: z.number().int(),
    /** أخذها من التجار ولم يمسحها المخزن بعد */
    taken: z.number().int(),
  }),
  /** تسليماته اليوم التي لم يصل معها موقعه. لا تمنع الإقفال، ويسأله عنها المشرف */
  withoutPlace: z.number().int(),
  held: z.array(heldShipmentSchema),
  /** نتائج من هاتفه لم تقبلها حال الشحنة، وتنتظر المشرف */
  unplaced: z.array(unplacedResultSchema),
});
export type CourierDay = z.infer<typeof courierDaySchema>;

export const acceptDayBody = z.object({
  /** العدد والمبلغ كما رآهما المندوب. إذا تغيرا بعدها تُعرض القائمة من جديد */
  count: z.number().int().min(0),
  amount,
});
export const closeDayBody = z.object({
  note: optionalText(400),
  /** كم شحنة عدّها الشاهد أمامه. إذا تغيرت بعدها لا يُقفل اليوم */
  kept: z.number().int().min(0),
});
export const dayNoteBody = z.object({ note: optionalText(400) });

export const courierRowSchema = z.object({
  courierId: z.uuid(),
  courierName: z.string(),
  main: mainCourier,
  branchName: z.string(),
  /** المتوقف يبقى في الجدول ما دام معه شيء */
  isActive: z.boolean(),
  state: z.enum(DAY_STATES),
  /** يومه المفتوح أو الذي أقفله اليوم. أقدم من اليوم يعني أنه لم يُقفل أمس */
  day: z.string().nullable(),
  onLeave: z.boolean(),
  /** المجاز في أول يوم عمل قادم تعود كل شحناته اليوم */
  leavesNext: z.boolean(),
  held: z.number().int(),
  heldValue: z.number().int(),
  kept: z.number().int(),
  /** خرجت قبل longHours ساعة وما زالت معه. الساعات من أرقام الفرع، ومعها يُفتح ما عُدّ */
  heldLong: z.number().int(),
  longHours: z.number().int(),
  mustReturn: z.number().int(),
  /** أعمار ما معه: عدد الشحنات في اليوم الأول والثاني وهكذا، وآخرها ما بعد التمديد */
  ages: z.array(z.number().int()),
  planned: z.number().int(),
  load: z.number().int(),
  /** حُددت له وحده. null يتبع حمولة الفرع */
  ownLoad: z.number().int().nullable(),
  /** priority ترتيبه فيها بين زملائه. null يعرفها بلا ترتيب */
  areas: z.array(z.object({ id, name: z.string(), priority: z.number().int().nullable() })),
});
export type CourierRow = z.infer<typeof courierRowSchema>;
export const courierRowsQuery = z.object({ branchId: idText });

export const courierSetupBody = z.object({
  /** null يتبع حمولة الفرع */
  load: z.number().int().min(1).max(500).nullable(),
  areaIds: z.array(id).max(200),
});
/** null يعمل وحده. يسري من التسليم القادم */
export const mainCourierBody = z.object({ mainCourierId: z.uuid().nullable() });
const MOST_SALARY = 100_000_000;
/** commission فارغة تتبع أرقام الفرع، وصفر لمن يعمل براتب */
export const courierPayBody = z.object({
  commission: amount.max(MOST_PAY, "المبلغ كبير جداً").nullable(),
  /** عمولته حسب المكان، تغلب commission. هذه الثلاثة تبقى كما هي إذا لم تُرسل */
  rates: courierRates.optional(),
  /** عن كل شحنة يستلمها من تاجر. null يتبع أرقام الفرع */
  pickupPay: amount.max(MOST_PAY, "المبلغ كبير جداً").nullable().optional(),
  /** راتبه في الشهر، وحده أو مع العمولة. null بلا راتب */
  salary: amount.max(MOST_SALARY, "المبلغ كبير جداً").positive("اكتب الراتب").nullable().optional(),
  /** يأخذ عمولته من نقده عند الإقفال، أو تبقى مستحقة له */
  takesAtClosing: z.boolean(),
  /** حد نقده هو. أقل من حد الفرع فقط، وnull يتبعه */
  cashLimit: amount.nullable(),
});
export const courierPaySchema = z.object({
  commission: z.number().int().nullable(),
  takesAtClosing: z.boolean(),
  branchCommission: z.number().int(),
  rates: courierRates,
  /** ما يسري عليه من فرعه ثم من الشركة، إذا لم يُحدد له شيء */
  branchRates: courierRates,
  pickupPay: z.number().int().nullable(),
  branchPickupPay: z.number().int(),
  salary: z.number().int().nullable(),
  cashLimit: z.number().int().nullable(),
  branchCashLimit: z.number().int(),
});
export type CourierPay = z.infer<typeof courierPaySchema>;
export const leaveBody = z
  .object({ from: z.iso.date("اختر اليوم"), to: z.iso.date("اختر اليوم"), note: optionalText(200) })
  .refine(({ from, to }) => from <= to, { path: ["to"], message: "نهاية الإجازة قبل بدايتها" });
export const leaveSchema = z.object({
  id,
  courierId: z.uuid(),
  courierName: z.string(),
  from: z.string(),
  to: z.string(),
  note: z.string().nullable(),
});
export type CourierLeave = z.infer<typeof leaveSchema>;

/** توزيع ما في مخزن الفرع على مندوبيه. اليوم الذي نوزع له، اليوم أو يوم عمل قادم. المجاز فيه لا يأخذ شيئاً */
export const dispatchQuery = z.object({ branchId: idText, day: z.iso.date() });
export const dispatchAreaSchema = z.object({
  areaId: id,
  areaName: z.string(),
  isCenter: z.boolean(),
  count: z.number().int(),
  amount: z.number().int(),
  unplanned: z.number().int(),
  /** من وُزعت عليهم، وكم لكل منهم */
  planned: z.array(
    z.object({
      courierId: z.uuid(),
      courierName: z.string(),
      mainName: z.string().nullable(),
      count: z.number().int(),
      /** نقده مع كل ما وُزع عليه فوق حده */
      overCash: z.boolean(),
    }),
  ),
  /** من يستطيع أخذ الباقي، والأنسب أولاً */
  candidates: z.array(
    z.object({
      courierId: z.uuid(),
      courierName: z.string(),
      /** تحته يعمل، فحد النقد حده هو */
      mainName: z.string().nullable(),
      room: z.number().int(),
      /** لا يتسع نقده لأول شحنة هنا. بلا مبلغ، لأن من يوزع يشهد على عدّ نقده */
      cashFull: z.boolean(),
      knowsArea: z.boolean(),
      priority: z.number().int().nullable(),
    }),
  ),
});
export type DispatchArea = z.infer<typeof dispatchAreaSchema>;
export const dispatchSchema = z.object({
  total: z.number().int(),
  unplanned: z.number().int(),
  areas: z.array(dispatchAreaSchema),
});
export type Dispatch = z.infer<typeof dispatchSchema>;
/** من يأخذ كل منطقة وبأي ترتيب. الترتيب يقرر من يُقترح أولاً */
export const AREA_GAPS = { no_courier: "بلا مندوب", no_priority: "بلا أولوية" } as const;
export type AreaGap = keyof typeof AREA_GAPS;
export const areaCouriersQuery = z.object({
  branchId: idText,
  gap: z.enum(Object.keys(AREA_GAPS) as [AreaGap, ...AreaGap[]]).optional(),
  zone: z.enum(ZONE_CODES).optional(),
});
export const areaCouriersSchema = z.object({
  areaId: id,
  areaName: z.string(),
  isCenter: z.boolean(),
  /** تنتظر التوزيع اليوم، كما في شاشته */
  waiting: z.number().int(),
  /** المرتبون أولاً بترتيبهم. المتوقف عن العمل لا يظهر */
  couriers: z.array(
    z.object({
      courierId: z.uuid(),
      courierName: z.string(),
      priority: z.number().int().nullable(),
    }),
  ),
});
export type AreaCouriers = z.infer<typeof areaCouriersSchema>;
export const areaCouriersListSchema = z.object({
  items: z.array(areaCouriersSchema),
  /** في الفرع كله، مهما كان المعروض */
  gaps: z.object({ no_courier: z.number().int(), no_priority: z.number().int() }),
});
export type AreaCouriersList = z.infer<typeof areaCouriersListSchema>;
export const areaCouriersBody = z
  .object({
    /** بالترتيب: الأول تُقترح عليه أولاً */
    ranked: z.array(z.uuid()).max(50),
    /** يعرفونها، ويأخذون ما لا يتسع للمرتبين */
    others: z.array(z.uuid()).max(100),
  })
  .refine(
    ({ ranked, others }) => new Set([...ranked, ...others]).size === ranked.length + others.length,
    {
      path: ["ranked"],
      message: "مندوب مكرر",
    },
  );

export const suggestBody = z.object({ branchId: id, day: z.iso.date() });
export const suggestResultSchema = z.object({
  planned: z.number().int(),
  unplanned: z.number().int(),
});
export const assignBody = z.object({
  branchId: id,
  day: z.iso.date(),
  areaId: id,
  /** null يلغي توزيعها */
  courierId: z.uuid().nullable(),
  /** من أي مندوب تُؤخذ. null تعني غير الموزعة */
  fromCourierId: z.uuid().nullable(),
  /** كم منها. بلا رقم تعني كلها */
  count: z.number().int().min(1).optional(),
});
