/**
 * جملة يكتبها الموظف كما يقولها، «راجعة البصرة منذ 3 أيام»، تصير فلاتر.
 * قواعد ثابتة لا تخمّن: ما لم يُفهم يبقى نصاً يُبحث عنه، والشاشة تعرض ما فُهم قبل أن يعتمد عليه أحد.
 */
import { literal, simplify } from "./arabic-text.ts";
import { daysAgo } from "./day-text.ts";
import { toLatinDigits } from "./phone.ts";
import { FAILURE_REASONS, type FailureReason } from "./shipment.ts";
import type { FilterValues } from "./shipment-conditions.ts";
import type { MoneyFilter } from "./shipment-money.ts";
import { WRITTEN_GOVERNORATES } from "./written-place.ts";

interface Named {
  id: number | string;
  name: string;
}
/** أسماء يعرفها من يكتب: فروع الشركة، ومندوبو فرعه */
export interface KnownNames {
  branches: readonly Named[];
  couriers: readonly Named[];
}

/** ما يُكتب بالحروف الموحدة، وما يعنيه */
type Rule = readonly [pattern: string, meaning: (found: string[]) => FilterValues];

const HARAKAT = /[\u064b-\u0652\u0640]/g;
/** بلا علامات ولا تشكيل، وبحروفه كما كُتبت: الأسماء في القاعدة لا تُوحَّد حروفها */
const tidy = (text: string): string =>
  toLatinDigits(text)
    .replace(HARAKAT, "")
    .replace(/(\d)[,٬](?=\d{3})/g, "$1")
    .replace(/[،,.؛:!؟?«»"'()]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
const plain = (text: string): string => simplify(tidy(text)).toLowerCase();

const TIMES: Record<string, number> = { الف: 1000, مليون: 1_000_000 };
const dinars = (count = "", unit = "") => String(Number(count) * (TIMES[unit] ?? 1));
const always = (values: FilterValues) => () => values;

const COMPANY = "(?:ال)?(?:اداره|شركه|مركز)";
/** «عند المندوب» وحدها حالة الشحنة، و«مالها عند المندوب» بعد تسليمها. فلا تُفهم هذه بلا كلمة المال */
const WHERE_MONEY: Record<
  Exclude<MoneyFilter, "owed" | "available" | "reserved" | "held">,
  string
> = {
  customer: "(?:عند |مع )(?:ال)?زبون",
  courier: "(?:(?:عند |مع |بذمه )(?:ال)?(?:مندوب|مندوبين)|لم يعد|ما انعد)",
  carrier: "(?:عند |مع |بذمه )?شركه (?:ال)?توصيل",
  branch: "(?:(?:في |ب)(?:صندوق )?(?:ال)?فرع|(?:في )?صندوق (?:ال)?فرع)",
  // قبل «في الطريق» وحدها، وهي عندهم إلى الإدارة
  to_merchant: "(?:خرج|خرجت|طلع|بالطريق) (?:الي التاجر|للتاجر)",
  to_company: `(?:(?:في الطريق|بالطريق)(?: (?:الي |لل|ل)${COMPANY})?|راح(?:ت)? لل${COMPANY})`,
  company: `(?:(?:في |ب|عند )?(?:صندوق )?${COMPANY})`,
  paid: "(?:(?:دفع|دفعت|وصل|مدفوع|مدفوعه)(?: (?:الي التاجر|للتاجر))?|عند التاجر)",
};
const HER_MONEY = "(?:مالها|فلوسها|نقدها|مبلغها|المال|النقد|الفلوس)";
const PAID = "(?:دفع|دفعت|تدفع|يدفع|ندفع|مدفوع|مدفوعه)";
/** «دفعة 12»، «استلام نقد رقم 5»، «رحلة 7» */
const document = (name: string, key: "payoutId" | "closingId" | "tripId"): Rule => [
  `(?:(?:في|من) )?(?:ال)?${name} (?:(?:التاجر|المندوب) )?(?:رقم )?(\\d{1,9})`,
  ([, number]) => ({ [key]: number ?? "" }),
];

/** قبل المبالغ، وإلا صارت «أكثر من 72» مبلغاً */
const WAITING_HOURS: Rule[] = [
  [
    "(?:في )?(?:ال)?مخزن (?:منذ |من )?(?:اكثر من |فوق )?(\\d+) (?:ساعه|ساعات)",
    ([, count]) => ({ idleHours: String(Math.min(Math.max(Number(count), 1), 720)) }),
  ],
  [
    "(?:مع|عند) (?:ال)?(?:مندوب|مندوبين) (?:منذ |من )?(?:اكثر من |فوق )?(\\d+) (?:ساعه|ساعات)",
    ([, count]) => ({ withCourierHours: String(Math.min(Math.max(Number(count), 1), 720)) }),
  ],
];

const MONEY: Rule[] = [
  document("(?:دفعه|كشف)", "payoutId"),
  document("(?:اقفال|تصفيه|استلام نقد)", "closingId"),
  document("رحله", "tripId"),
  [`(?:${HER_MONEY} )?(?:لم|ما|غير) ${PAID}(?: (?:الي التاجر|للتاجر))?`, always({ money: "owed" })],
  [`(?:${HER_MONEY} )?جاهز(?:ه)? للدفع`, always({ money: "available" })],
  [`(?:${HER_MONEY} )?محجوز(?:ه)?(?: في دفعه)?`, always({ money: "reserved" })],
  [`${HER_MONEY} (?:موقوف|موقوفه|قيد التحقق)`, always({ money: "held" })],
  [`${PAID} (?:الي التاجر|للتاجر)`, always({ money: "paid" })],
  ...Object.entries(WHERE_MONEY).map(
    ([place, written]): Rule => [`${HER_MONEY} ${written}`, always({ money: place })],
  ),
  [
    "(?:مبلغها )?(?:فوق|اكثر من|اكبر من) (\\d+)(?: (الف|مليون))?(?: دينار)?",
    ([, count, unit]) => ({ minAmount: dinars(count, unit) }),
  ],
  [
    "(?:مبلغها )?(?:تحت|اقل من|اصغر من) (\\d+)(?: (الف|مليون))?(?: دينار)?",
    ([, count, unit]) => ({ maxAmount: dinars(count, unit) }),
  ],
];

const DELIVERED = "(?:ال)?(?:مسلمه|سلمت|سلمناها|واصله|وصلت)";
const delivered = (first: number, last: number): FilterValues => ({
  deliveredFrom: daysAgo(first),
  deliveredTo: daysAgo(last),
});
const created = (first: number, last: number): FilterValues => ({
  createdFrom: daysAgo(first),
  createdTo: daysAgo(last),
});
const STORED = "(?:دخلت|وصلت) (?:الي |لل|ل)?(?:ال)?مخزن";
const stored = (first: number, last: number): FilterValues => ({
  storedFrom: daysAgo(first),
  storedTo: daysAgo(last),
});
const MOVED = "(?:تحركت|اخر حركتها|اخر حركه|تغيرت)";
const moved = (first: number, last: number): FilterValues => ({
  movedFrom: daysAgo(first),
  movedTo: daysAgo(last),
});
/** «آخر 7 أيام» فيها اليوم، وأكثر ما يُكتب في الرابط 999 */
const lastDays = (count = "") => Math.min(Math.max(Number(count), 1), 999) - 1;
const POSTPONED = "(?:ال)?(?:مؤجله|موجله|مؤجلات|موجلات|اجلت|تاجلت)";
/** كل ما حدث في يوم يُسأل عنه بالكلام نفسه */
const happened = (verb: string, on: (first: number, last: number) => FilterValues): Rule[] => [
  [`${verb} (?:هذا )?اليوم`, always(on(0, 0))],
  [`${verb} (?:امس|البارحه)`, always(on(1, 1))],
  [`${verb} (?:في |خلال )?اخر (\\d+) (?:ايام|يوم|يوما)`, ([, n]) => on(lastDays(n), 0)],
  [`${verb} (?:هذا الاسبوع|اخر اسبوع)`, always(on(6, 0))],
];
const TIME: Rule[] = [
  // «وصلت المخزن» قبل «وصلت» وحدها، وهي عندهم «سُلّمت»
  ...happened(STORED, stored),
  ...happened(MOVED, moved),
  ...happened(DELIVERED, delivered),
  [`${POSTPONED} (?:(?:الي|ل) )?(?:اليوم|لليوم)`, always({ postponed: "today" })],
  [`${POSTPONED} (?:(?:الي|ل) )?(?:غدا|الغد|غد|باجر|بعد اليوم)`, always({ postponed: "later" })],
  [`${POSTPONED} (?:و)?(?:فات|فايت)(?: موعدها)?`, always({ postponed: "past" })],
  ["(?:فات|فايت) موعدها", always({ postponed: "past" })],
  [POSTPONED, always({ postponed: "today" })],
  ["(?:في |خلال )?اخر (\\d+) (?:ايام|يوم|يوما)", ([, n]) => created(lastDays(n), 0)],
  ["(?:هذا الاسبوع|اخر اسبوع)", always(created(6, 0))],
  ["(?:اخر شهر|هذا الشهر)", always(created(29, 0))],
  ...(
    [
      ["(\\d+) (?:ايام|يوم|يوما)", null],
      ["يومين", 2],
      ["(?:يوم|يوم واحد)", 1],
      ["اسبوع", 7],
      ["اسبوعين", 14],
    ] as const
  ).map(
    ([length, days]): Rule => [
      `(?:(?:ال)?متاخر(?:ه|ات) )?(?:(?:بلا|بدون) حركه )?(?:منذ |من |صار لها |صارلها )?${length}`,
      ([, count]) => ({ idleDays: String(Math.min(Math.max(days ?? Number(count), 1), 365)) }),
    ],
  ),
  ["(?:ال)?متاخر(?:ه|ات)", always({ late: "true" })],
];

const STATE: Rule[] = [
  ["(?:بلا|بدون) منطقه", always({ needsArea: "true" })],
  ["(?:بلا|بدون) ملصق", always({ unprinted: "true" })],
  ["خارج الدوام", always({ offHours: "true" })],
  ["(?:لم تنته|لم تنتهي|المفتوحه|مفتوحه)(?: بعد)?", always({ open: "true" })],
  ["(\\d+) (?:مرات|محاولات)", ([, count]) => ({ minAttempts: count ?? "" })],
  ["(?:مرتين|محاولتين)", always({ minAttempts: "2" })],
  ["(?:اعيدت|رجعت) (?:الي التاجر|للتاجر)", always({ status: "returned" })],
  ["(?:ال)?راجع(?:ه|ات)?(?: (?:الي التاجر|للتاجر))?", always({ direction: "return" })],
  ["(?:ال)?جديد(?:ه|ات)", always({ status: "new" })],
  ["(?:مستلمه من التاجر)", always({ status: "picked_up" })],
  ["(?:في الطريق|بين الفروع)", always({ status: "in_transit" })],
  [
    "(?:خرجت للتوصيل|خرجت|قيد التوصيل|مع المندوب|مع المندوبين|عند المندوب)",
    always({ status: "out_for_delivery" }),
  ],
  [DELIVERED, always({ status: "delivered" })],
  ["(?:ال)?(?:ملغاه|ملغيه|ملغيات)", always({ status: "cancelled" })],
  ["(?:ال)?(?:مفقوده|ضايعه|ضائعه|تالفه)", always({ status: "lost" })],
];

const OTHER_REASONS: Partial<Record<FailureReason, string>> = {
  no_answer: "(?:لا ترد|لم يرد|ما يرد|مايرد|ما ترد)",
  phone_off: "(?:هاتفه مغلق|مغلق|مقفل)",
  refused: "(?:رفض|رفضت|رافض|رافضه|رفضها)",
};
const REASONS: Rule[] = (Object.keys(FAILURE_REASONS) as FailureReason[]).flatMap((reason) =>
  [literal(plain(FAILURE_REASONS[reason])), OTHER_REASONS[reason]]
    .filter((pattern) => pattern !== undefined)
    .map((pattern): Rule => [`(?:سببها )?${pattern}`, always({ reason })]),
);

const DAYS: Rule[] = [
  ["(?:اضيفت |انشئت )?اليوم", always(created(0, 0))],
  ["(?:اضيفت |انشئت )?(?:امس|البارحه)", always(created(1, 1))],
];

/** الاسم الأطول أولاً، فلا تأخذ «النجف» نصف «النجف الأشرف» */
const longestFirst = (names: readonly Named[]) =>
  names
    .map(({ id, name }) => ({ id: String(id), name: plain(name).replace(/^(?:فرع )?(?:ال)?/, "") }))
    .filter(({ name }) => name.length > 1)
    .sort((a, b) => b.name.length - a.name.length);

const courierRules = (couriers: readonly Named[]): Rule[] =>
  longestFirst(couriers).map(({ id, name }) => [
    `(?:(?:مع|عند|بعهده) )?(?:المندوب )?(?:ال)?${literal(name)}`,
    always({ courierId: id }),
  ]);

/** «إلى البصرة» محافظة الزبون، و«من البصرة» الفرع الذي خرجت منه، و«في البصرة» مكانها الآن */
function placeRules(branches: readonly Named[]): Rule[] {
  const known = longestFirst(branches);
  const cities = WRITTEN_GOVERNORATES.map(([name, id]) => ({ id, name })).sort(
    (a, b) => b.name.length - a.name.length,
  );
  return [
    ...known.flatMap(({ id, name }): Rule[] => {
      const written = `(?:ال)?${literal(name)}`;
      return [
        [
          `(?:مرت|دخلت|ماره) (?:علي |من |في |ب)?(?:مخزن )?(?:فرع )?${written}`,
          always({ passedBranchId: id }),
        ],
        [`(?:الي|ل) ?فرع ${written}`, always({ toBranchId: id })],
        [`من (?:فرع )?${written}`, always({ fromBranchId: id })],
        [`(?:في |ب)?مخزن ${written}`, always({ atBranchId: id, status: "at_warehouse" })],
        [`(?:في )?فرع ${written}`, always({ atBranchId: id })],
      ];
    }),
    ...cities.map(
      ({ id, name }): Rule => [
        `(?:الي |ل|لل|زبونها في |محافظه )(?:ال)?${literal(name)}`,
        always({ governorate: id }),
      ],
    ),
    ...known.map(
      ({ id, name }): Rule => [`(?:في |ب)?(?:ال)?${literal(name)}`, always({ atBranchId: id })],
    ),
    ...cities.map(
      ({ id, name }): Rule => [`(?:في |ب)?(?:ال)?${literal(name)}`, always({ governorate: id })],
    ),
  ];
}

const STORE: Rule[] = [["(?:في )?(?:ال)?مخزن", always({ status: "at_warehouse" })]];

/** كلمات تربط الجملة، ولا يُبحث عنها */
const LINKS = new Set(
  "شحنه شحنات الشحنات الشحنه كل جميع التي الي هي و او في من مع عند منذ التاجر تاجر لتاجر للتاجر المندوب مندوب فرع دينار مبلغها موجوده".split(
    " ",
  ),
);

const BARE_PLACE = ["atBranchId", "governorate"];
/** كلمة تقول إن بعدها مكاناً: «في البصرة»، «إلى البصرة» */
const NAMED_PLACE = /(?:^| )(?:في|الي|من|فرع|مخزن|محافظه) /;

/** مكان كلمة فُهمت. يبقى عدد الكلمات كما هو، فنعرف ما كُتب مكان كل واحدة */
const TAKEN = "\u0000";
const taken = (words: string): string => words.replace(/[^ ]+/g, TAKEN);

/** ما فُهم فلاتر، وما بقي في q. الجملة التي لم يُفهم منها شيء تعود كلها في q كما كُتبت */
export function readShipmentSentence(
  text: string,
  { branches, couriers }: KnownNames,
): FilterValues {
  let rest = ` ${plain(text)} `;
  const values: FilterValues = {};
  const rules = [
    ...WAITING_HOURS,
    ...MONEY,
    ...courierRules(couriers),
    ...TIME,
    ...STATE,
    ...REASONS,
    ...placeRules(branches),
    ...STORE,
    ...DAYS,
  ];
  for (const [pattern, meaning] of rules) {
    const found = new RegExp(` و?${pattern}(?= )`).exec(rest);
    if (!found) continue;
    const meant = meaning([...found]);
    // أول معنى للفلتر يبقى، والكلمة الثانية تُترك للبحث
    if (Object.keys(meant).some((key) => key in values)) continue;
    Object.assign(values, meant);
    rest = rest.replace(found[0], taken(found[0]));
  }
  if (Object.keys(values).length === 0) return { q: text.trim() };
  const written = tidy(text).split(" ");
  const left = rest
    .trim()
    .split(" ")
    .flatMap((word, i) => (word === TAKEN || LINKS.has(word) ? [] : [written[i] ?? word]));
  if (left.length > 0) values.q = left.join(" ");
  // «أزياء ليان النجف» اسم تاجر فيه اسم مدينة، لا بحث في فرع النجف
  const isCityInName =
    left.length > 0 && Object.keys(values).every((key) => ["q", ...BARE_PLACE].includes(key));
  if (isCityInName && !NAMED_PLACE.test(plain(text))) return { q: text.trim() };
  // «راجعة» في كلامهم ما زالت في الطريق، لا ما استلمه التاجر من سنة
  if (values.direction === "return" && !values.status && !values.deliveredFrom)
    values.open = "true";
  return values;
}
