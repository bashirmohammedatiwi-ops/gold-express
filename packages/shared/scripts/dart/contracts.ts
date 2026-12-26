/** ما يحتاجه الهاتف من العقود. شاشة جديدة تعني سطراً هنا */
import { z } from "zod";
import {
  DISCOUNT_PER_DAY,
  DISCOUNT_PER_SHIPMENT,
  errorSchema,
  INVITE_HOURS,
  JOBS,
  MEMBER_JOBS,
  MEMBER_POWERS,
  type MemberJob,
  type MemberPower,
  memberInviteSchema,
  memberLoginSchema,
  memberMeSchema,
  memberNowSchema,
  memberPlaceSchema,
  memberStoreSchema,
  POWER_LABELS,
  teamLogEntry,
  teamLogSchema,
  teamMemberSchema,
  teamSchema,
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
};

const powerLabel = (power: MemberPower): string =>
  (POWER_LABELS as Partial<Record<MemberPower, string>>)[power] ?? "";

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
      can: (job) => JOBS[job as MemberJob].can,
      cannot: (job) => JOBS[job as MemberJob].cannot,
      fixed: (job) => ({ list: "MemberPower", values: JOBS[job as MemberJob].fixed }),
      optional: (job) => ({ list: "MemberPower", values: JOBS[job as MemberJob].optional }),
    },
  },
];

const CONSTANTS = {
  inviteHours: INVITE_HOURS,
  discountPerShipment: DISCOUNT_PER_SHIPMENT,
  discountPerDay: DISCOUNT_PER_DAY,
};

export function dartContracts(): string {
  const registry = z.registry<{ id: string }>();
  for (const [id, schema] of Object.entries(MODELS)) registry.add(schema, { id });
  const { schemas } = z.toJSONSchema(registry, { uri: (id) => id });
  return writeDart({ models: schemas, enums: ENUMS, constants: CONSTANTS });
}
