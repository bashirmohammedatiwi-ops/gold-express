/** الأقاليم والفروع والمحطات */
import { z } from "zod";
import { STATION_KINDS } from "../access.ts";
import { GOVERNORATE_CODES } from "../governorates.ts";
import { MOST_AREAS } from "./areas.ts";
import { contactPhone, emergencyNumber, id, optionalText, text } from "./fields.ts";

export const regionCreateBody = z.object({ name: text(80, 2) });
export const regionUpdateBody = regionCreateBody.extend({ isActive: z.boolean() }).partial();
export const regionSchema = z.object({
  id,
  name: z.string(),
  isActive: z.boolean(),
  branchCount: z.number().int(),
});
export type Region = z.infer<typeof regionSchema>;

/**
 * أين وصل الفرع في الانتقال إلى هذا النظام. يمشي إلى الأمام وحده بعد أول شحنة فيه.
 * handover: على القديم، ويستلم هنا ما طرفه الآخر فرع يعمل. alongside: يعمل هنا مع بعض تجاره، والبقية على القديم.
 */
export const BRANCH_STAGE_LABELS = {
  not_started: "لم يبدأ",
  handover: "يستلم ويسلّم فقط",
  alongside: "يعمل مع القديم",
  working: "يعمل",
} as const;
export type BranchStage = keyof typeof BRANCH_STAGE_LABELS;
export const BRANCH_STAGES = Object.keys(BRANCH_STAGE_LABELS) as [BranchStage, ...BranchStage[]];
/** ما زال عنده نظامان، فنقده وشحناته هنا بعض عمله لا كله */
export const usesOldSystem = (stage: BranchStage): boolean =>
  stage === "handover" || stage === "alongside";

export const branchCreateBody = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{2,6}$/, "من 2 إلى 6 أحرف إنكليزية أو أرقام، مثال: NJF"),
  name: text(120, 2),
  governorate: z.enum(GOVERNORATE_CODES, "اختر المحافظة"),
  regionId: id.nullable(),
  phone: contactPhone,
  /** ما جرّبه مدير الفرع واتصل به. null قبل ذلك */
  emergencyPhone: emergencyNumber.optional(),
  address: optionalText(300),
  stage: z.enum(BRANCH_STAGES, "اختر كيف يعمل"),
});
export const branchUpdateBody = branchCreateBody
  .extend({
    isActive: z.boolean(),
    /** لماذا يُغلق. يلزم مع isActive: false، ويُكتب في السجل */
    closeReason: optionalText(200),
    /** سبب إيقاف الشحنات الجديدة منه وإليه، والمفتوح يكتمل. null إذا يستقبلها */
    pausedReason: optionalText(200),
    /** تنتقل إليه يوم يبدأ. لفرع لم يبدأ */
    areasAtOpening: z.array(id).max(MOST_AREAS, `${MOST_AREAS} منطقة كحد أقصى`),
  })
  .partial();

export const branchSchema = z.object({
  id,
  code: z.string(),
  name: z.string(),
  governorate: z.enum(GOVERNORATE_CODES),
  regionId: id.nullable(),
  regionName: z.string().nullable(),
  phone: z.string().nullable(),
  emergencyPhone: z.string().nullable(),
  address: z.string().nullable(),
  isActive: z.boolean(),
  stage: z.enum(BRANCH_STAGES),
  pausedReason: z.string().nullable(),
  managerName: z.string().nullable(),
  staffCount: z.number().int(),
});
export type Branch = z.infer<typeof branchSchema>;

type BranchState = Pick<Branch, "isActive" | "stage" | "pausedReason">;
export const branchStateLabel = ({ isActive, stage, pausedReason }: BranchState): string => {
  if (!isActive) return "متوقف";
  return pausedReason === null ? BRANCH_STAGE_LABELS[stage] : "لا يستقبل شحنات جديدة";
};
/** يعمل كاملاً، فلا داعي لذكر حالته */
export const isPlainlyWorking = ({ isActive, stage, pausedReason }: BranchState): boolean =>
  isActive && stage === "working" && pausedReason === null;

/** أسماء كل الفروع العاملة، لاختيار الوجهة. لا تكشف غير الاسم لمن هو خارج نطاقها */
export const branchNameSchema = z.object({ id, name: z.string() });
export type BranchName = z.infer<typeof branchNameSchema>;

export const stationCreateBody = z.object({
  branchId: id,
  name: text(120, 2),
  kind: z.enum(STATION_KINDS, "اختر النوع"),
  address: optionalText(300),
});
/** المحطة لا تنتقل بين الفروع، لأن موظفيها وشحناتها مرتبطون بفرعها */
export const stationUpdateBody = stationCreateBody
  .omit({ branchId: true })
  .extend({ isActive: z.boolean() })
  .partial();
export const stationSchema = z.object({
  id,
  branchId: id,
  branchName: z.string(),
  name: z.string(),
  kind: z.enum(STATION_KINDS),
  address: z.string().nullable(),
  isActive: z.boolean(),
  staffCount: z.number().int(),
  /** الشحنات الموجودة فيها الآن */
  shipmentCount: z.number().int(),
});
export type Station = z.infer<typeof stationSchema>;
