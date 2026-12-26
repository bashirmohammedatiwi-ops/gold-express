/** ما يحتاجه الهاتف من العقود. شاشة جديدة تعني سطراً هنا */
import { z } from "zod";
import {
  CASH_STEP,
  CHANGE_KINDS,
  CHANGE_WAYS,
  CHANGES,
  type ChangeKind,
  codeSentSchema,
  DISCOUNT_PER_DAY,
  DISCOUNT_PER_SHIPMENT,
  errorSchema,
  GOVERNORATE_CODES,
  GOVERNORATES,
  type Governorate,
  HANDOVER_KIND_CODES,
  HANDOVER_STATUS_CODES,
  handoverItemSchema,
  INVITE_HOURS,
  JOBS,
  LEAST_AMOUNT,
  LEAST_PERCENT,
  MEMBER_JOBS,
  MEMBER_POWERS,
  type MemberJob,
  type MemberPower,
  MOST_PERCENT,
  memberInviteSchema,
  memberLoginSchema,
  memberMeSchema,
  memberNowSchema,
  memberPlaceSchema,
  memberStoreSchema,
  merchantRulesSchema,
  messageReadingSchema,
  OWN_NEED_CODES,
  OWN_TONES,
  OWN_VIEW_CODES,
  OWN_VIEWS,
  type OwnView,
  ownAmountAskSchema,
  ownAmountSchema,
  ownAreaSchema,
  ownChangeDatesSchema,
  ownChangeOptionSchema,
  ownChangeSchema,
  ownHandoverListSchema,
  ownHandoverRowSchema,
  ownHandoverSchema,
  ownHandoverWorkSchema,
  ownPickupPlaceSchema,
  ownPickupSchema,
  ownPickupTimeSchema,
  ownQuoteSchema,
  ownShipmentCountsSchema,
  ownShipmentListSchema,
  ownShipmentSchema,
  ownShipmentStepSchema,
  ownShipmentSummarySchema,
  PICKUP_PART_CODES,
  POWER_LABELS,
  RETURN_FLAW_CODES,
  RETURN_FLAWS,
  type ReturnFlaw,
  teamLogEntry,
  teamLogSchema,
  teamMemberSchema,
  teamSchema,
  VALUE_NEEDED_ABOVE,
  workSentences,
} from "../../src/index.ts";
import { type DartEnum, writeDart } from "./writer.ts";

const MODELS: Record<string, z.ZodType> = {
  ErrorBody: errorSchema,
  MemberLogin: memberLoginSchema,
  MemberStore: memberStoreSchema,
  MemberPlace: memberPlaceSchema,
  MemberInvite: memberInviteSchema,
  MemberNow: memberNowSchema,
  MemberMe: memberMeSchema,
  TeamMember: teamMemberSchema,
  Team: teamSchema,
  TeamLog: teamLogEntry,
  TeamLogPage: teamLogSchema,
  OwnShipmentRow: ownShipmentSummarySchema,
  OwnShipmentPage: ownShipmentListSchema,
  OwnShipmentCounts: ownShipmentCountsSchema,
  OwnShipmentStep: ownShipmentStepSchema,
  OwnChange: ownChangeSchema,
  OwnChangeOption: ownChangeOptionSchema,
  OwnChangeDates: ownChangeDatesSchema,
  CodeSent: codeSentSchema,
  OwnShipment: ownShipmentSchema,
  OwnAmountAsk: ownAmountAskSchema,
  OwnAmount: ownAmountSchema,
  MerchantRules: merchantRulesSchema,
  OwnArea: ownAreaSchema,
  OwnQuote: ownQuoteSchema,
  MessageReading: messageReadingSchema,
  OwnPickupTime: ownPickupTimeSchema,
  OwnPickup: ownPickupSchema,
  OwnPickupPlace: ownPickupPlaceSchema,
  OwnHandoverRow: ownHandoverRowSchema,
  OwnHandoverWork: ownHandoverWorkSchema,
  HandoverItem: handoverItemSchema,
  OwnHandover: ownHandoverSchema,
  OwnHandoverPage: ownHandoverListSchema,
};

const powerLabel = (power: MemberPower): string =>
  (POWER_LABELS as Partial<Record<MemberPower, string>>)[power] ?? "";

/** كما يبدأ من يُضاف الآن، قبل أن يُفتح له شيء */
const asHired = (job: string) =>
  workSentences({ job: job as MemberJob, powers: JOBS[job as MemberJob].optional });

const ENUMS: DartEnum[] = [
  {
    name: "MemberPower",
    values: MEMBER_POWERS,
    fields: { label: (power) => powerLabel(power as MemberPower) },
  },
  {
    name: "MemberJob",
    values: MEMBER_JOBS,
    fields: {
      label: (job) => JOBS[job as MemberJob].label,
      can: (job) => asHired(job).canText,
      cannot: (job) => asHired(job).cannotText,
      fixed: (job) => ({ list: "MemberPower", values: JOBS[job as MemberJob].fixed }),
      optional: (job) => ({ list: "MemberPower", values: JOBS[job as MemberJob].optional }),
    },
  },
  {
    name: "Governorate",
    values: GOVERNORATE_CODES,
    fields: { label: (code) => GOVERNORATES[code as Governorate] },
  },
  {
    name: "OwnView",
    values: OWN_VIEW_CODES,
    fields: { label: (view) => OWN_VIEWS[view as OwnView] },
  },
  {
    name: "ChangeKind",
    values: CHANGE_KINDS,
    fields: { label: (kind) => CHANGES[kind as ChangeKind] },
  },
  { name: "HandoverKind", values: HANDOVER_KIND_CODES, fields: {} },
  {
    name: "ReturnFlaw",
    values: RETURN_FLAW_CODES,
    fields: { label: (flaw) => RETURN_FLAWS[flaw as ReturnFlaw] },
  },
  { name: "HandoverStatus", values: HANDOVER_STATUS_CODES, fields: {} },
  { name: "PickupPart", values: PICKUP_PART_CODES, fields: {} },
  { name: "ChangeWay", values: CHANGE_WAYS, fields: {} },
  { name: "OwnTone", values: OWN_TONES, fields: {} },
  { name: "OwnNeed", values: OWN_NEED_CODES, fields: {} },
];

const CONSTANTS = {
  inviteHours: INVITE_HOURS,
  discountPerShipment: DISCOUNT_PER_SHIPMENT,
  discountPerDay: DISCOUNT_PER_DAY,
  cashStep: CASH_STEP,
  leastAmount: LEAST_AMOUNT,
  leastPercent: LEAST_PERCENT,
  mostPercent: MOST_PERCENT,
  valueNeededAbove: VALUE_NEEDED_ABOVE,
};

export function dartContracts(): string {
  const registry = z.registry<{ id: string }>();
  for (const [id, schema] of Object.entries(MODELS)) registry.add(schema, { id });
  const { schemas } = z.toJSONSchema(registry, { uri: (id) => id });
  return writeDart({ models: schemas, enums: ENUMS, constants: CONSTANTS });
}
