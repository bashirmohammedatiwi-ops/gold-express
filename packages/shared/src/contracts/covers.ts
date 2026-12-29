/** التغطية المؤقتة: موظف يعمل بدور آخر في فرع آخر، من يوم إلى يوم، ثم تنتهي وحدها */
import { z } from "zod";
import { id, idText, text } from "./fields.ts";
import { roleKeySchema } from "./roles.ts";

/** أطول تغطية بالأيام. من يبقى أكثر يُنقل إلى الفرع */
export const COVER_MOST_DAYS = 92;
/** أكثر فروع تُعطى في مرة واحدة */
export const COVER_MOST_BRANCHES = 10;

export const COVER_STATES = {
  live: "تعمل الآن",
  coming: "تبدأ لاحقاً",
  past: "انتهت",
} as const;
/** مرشّح للتغطيات السارية، وليس حالة جديدة للتغطية. */
export const COVER_FILTERS = { ending: "تنتهي اليوم أو غدًا", ...COVER_STATES } as const;
export type CoverState = keyof typeof COVER_STATES;
const STATE_CODES = Object.keys(COVER_STATES) as [CoverState, ...CoverState[]];

const DAY = 86_400_000;
export const coverBody = z
  .object({
    userId: z.uuid(),
    role: roleKeySchema,
    /** لكل فرع تغطية وحدها، فتُنهى واحدة وتبقى الأخرى */
    branchIds: z
      .array(id)
      .min(1, "اختر الفرع")
      .max(COVER_MOST_BRANCHES, `أكثر ما يُعطى مرة واحدة ${COVER_MOST_BRANCHES} فروع`),
    startsOn: z.iso.date("اختر اليوم"),
    /** آخر يوم يعمل فيه */
    endsOn: z.iso.date("اختر اليوم"),
    reason: text(200, 3),
  })
  .superRefine(({ startsOn, endsOn }, ctx) => {
    const days = (Date.parse(endsOn) - Date.parse(startsOn)) / DAY + 1;
    if (days < 1) {
      ctx.addIssue({ code: "custom", path: ["endsOn"], message: "آخر يوم قبل أول يوم" });
    }
    if (days > COVER_MOST_DAYS) {
      ctx.addIssue({
        code: "custom",
        path: ["endsOn"],
        message: `أطول تغطية ${COVER_MOST_DAYS} يوماً. من يبقى أكثر يُنقل إلى الفرع`,
      });
    }
  });
export const coverEndBody = z.object({ reason: text(200, 3) });

export const coverSchema = z.object({
  id,
  userId: z.uuid(),
  userName: z.string(),
  /** عمله الأصلي ومكانه */
  homeRole: z.string(),
  homePlace: z.string(),
  role: z.string(),
  roleLabel: z.string(),
  branchId: id,
  branchName: z.string(),
  startsOn: z.string(),
  endsOn: z.string(),
  reason: z.string(),
  givenByName: z.string(),
  givenAt: z.string(),
  state: z.enum(STATE_CODES),
  /** أُنهيت قبل موعدها */
  endedAt: z.string().nullable(),
  endedByName: z.string().nullable(),
  endReason: z.string().nullable(),
  /** رؤية التغطية لا تفتح بالضرورة ملف الموظف الأصلي أو يوم فرع التغطية */
  canViewUser: z.boolean(),
  branchInScope: z.boolean(),
  /** يستطيع المستخدم الحالي أن ينهيها الآن */
  canEnd: z.boolean(),
  /** في صندوقه بهذا الفرع نقد. بلا مبلغه */
  leavesCash: z.boolean(),
});
export type Cover = z.infer<typeof coverSchema>;

export const coverListQuery = z.object({
  userId: z.uuid().optional(),
  branchId: idText.optional(),
  state: z.enum(STATE_CODES).or(z.literal("ending")).optional(),
  cursor: idText.optional(),
});
export const coverListSchema = z.object({
  items: z.array(coverSchema),
  nextCursor: id.nullable(),
});
export type CoverList = z.infer<typeof coverListSchema>;

/** ما يختار منه صاحب الحساب في أعلى الشاشة: عمله، أو فرع يغطيه */
export const workSchema = z.object({
  home: z.object({ roleLabel: z.string(), place: z.string() }),
  /** null لعمله الأصلي */
  coverId: id.nullable(),
  covers: z.array(
    z.object({
      id,
      roleLabel: z.string(),
      branchName: z.string(),
      startsOn: z.string(),
      endsOn: z.string(),
      isLive: z.boolean(),
      /** يعدّ نقداً فيها، فيسلّم صندوقه قبل آخر يوم */
      handlesCash: z.boolean(),
    }),
  ),
});
export type Work = z.infer<typeof workSchema>;
export const workBody = z.object({ coverId: id.nullable() });

/**
 * بأي عمل تظن الشاشة أنها تعمل: رقم التغطية، أو home. إذا بدّله صاحبه من نافذة ثانية أو انتهت التغطية
 * يُرفض الطلب، فلا يُنفذ في فرع ما كُتب لفرع آخر.
 */
export const WORK_HEADER = "x-dahab-work";
export const HOME_WORK = "home";
