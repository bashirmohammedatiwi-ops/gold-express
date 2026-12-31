/** أرقام عمل الفرع وتقويمه كما تسري الآن: الفرع أولاً، ثم الشركة، ثم القيم الأولية */
import {
  type Allowance,
  deadline,
  INITIAL_WORK_RULES,
  isoDayOf,
  nextWorkDay,
  type Workplace,
  type WorkRules,
} from "@dahab/shared";
import { and, eq, gte, inArray, isNull, or } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import type { Tx } from "../db/client.ts";
import { holidays, workRules } from "../db/schema/index.ts";

/** عطل أقدم من هذا لا تدخل في حساب شحنة ما زالت مع مندوب */
const LOOK_BACK_DAYS = 60;

/** null للإدارة العامة: أرقام الشركة وعطلها وحدها */
export async function workplaceOf(tx: Tx, branchId: number | null): Promise<Workplace> {
  const isHere = (column: PgColumn) =>
    branchId === null ? isNull(column) : or(isNull(column), eq(column, branchId));
  const rows = await tx.select().from(workRules).where(isHere(workRules.branchId));
  const company = rows.find((row) => row.branchId === null);
  const own = branchId === null ? undefined : rows.find((row) => row.branchId === branchId);
  const from = isoDayOf(new Date(Date.now() - LOOK_BACK_DAYS * 86_400_000));
  const days = await tx
    .select({ day: holidays.day })
    .from(holidays)
    .where(and(isHere(holidays.branchId), gte(holidays.day, from)));
  return {
    rules: { ...INITIAL_WORK_RULES, ...company?.rules, ...own?.rules },
    calendar: {
      daysOff: own?.daysOff ?? company?.daysOff ?? [],
      holidays: days.map(({ day }) => day),
    },
    today: isoDayOf(new Date()),
  };
}

/** أرقام عدة فروع بقراءة واحدة، بلا تقويمها. لقائمة شحنات من فروع مختلفة */
export async function rulesIn(
  tx: Tx,
  branchIds: readonly number[],
): Promise<(branchId: number | null) => WorkRules> {
  const rows = await tx
    .select({ branchId: workRules.branchId, rules: workRules.rules })
    .from(workRules)
    .where(or(isNull(workRules.branchId), inArray(workRules.branchId, [...branchIds])));
  const byBranch = new Map(rows.map(({ branchId, rules }) => [branchId, rules]));
  const defaults = { ...INITIAL_WORK_RULES, ...byBranch.get(null) };
  return (branchId) => ({
    ...defaults,
    ...(branchId === null ? undefined : byBranch.get(branchId)),
  });
}

/** عتبات القيمة ونحوها لا تحتاج إلى تحميل تقويم العطل. */
export async function rulesAtBranch(tx: Tx, branchId: number): Promise<WorkRules> {
  const at = await rulesIn(tx, [branchId]);
  return at(branchId);
}

/** يشمل ملف الإدارة العامة (null) عند طلبه، ولا يجلب العطل لحسابات لا تحتاجها. */
export async function rulesForBranches(
  tx: Tx,
  branchIds: readonly (number | null)[],
): Promise<Map<number | null, WorkRules>> {
  const result = new Map<number | null, WorkRules>();
  if (!branchIds.length) return result;
  const ids = [...new Set(branchIds)];
  const at = await rulesIn(
    tx,
    ids.filter((id) => id !== null),
  );
  for (const id of ids) result.set(id, at(id));
  return result;
}

/** متى تنتهي مهلة تبدأ الآن في هذا المكان */
export async function dueAt(tx: Tx, branchId: number | null, allowance: Allowance): Promise<Date> {
  const { rules, calendar } = await workplaceOf(tx, branchId);
  return deadline(new Date(), allowance, { calendar, hours: rules });
}

/** آخر لحظة من يوم العمل الذي بعد هذه المدة. صفر يعني نهاية اليوم */
export function endOfWorkDay({ today, calendar }: Workplace, days: number): Date {
  let day = today;
  for (let i = 0; i < days; i++) day = nextWorkDay(day, calendar);
  return new Date(`${day}T23:59:59+03:00`);
}
