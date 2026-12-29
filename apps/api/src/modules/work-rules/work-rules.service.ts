/** أرقام عمل الفروع وعطلها: ما يسري في كل مكان، ومن غيّره */
import {
  type courierRatesBody,
  type holidayBody,
  INITIAL_WORK_RULES,
  isoDayOf,
  type RuleChange,
  ratesText,
  ruleShown,
  ruleValue,
  WEEKDAYS,
  WORK_RULE_CODES,
  WORK_RULES,
  type WorkRule,
  type WorkRulesView,
  type weekendBody,
  type workRuleBody,
  type workRulesBody,
} from "@dahab/shared";
import { and, asc, eq, gte, isNull, or, sql } from "drizzle-orm";
import type { z } from "zod";
import { type Db, elevated, onlyRow, type Tx } from "../../db/client.ts";
import { auditLog, holidays, workRules } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { changes, writeAudit } from "../../lib/audit.ts";
import { AppError, notFound } from "../../lib/errors.ts";
import { workplaceOf } from "../../lib/workplace.ts";
import { branchName } from "../organization/branches.service.ts";

const COMPANY = "company";
const CHANGED = "work_rules.updated";

type Saved = Pick<typeof workRules.$inferSelect, "rules" | "daysOff" | "courierRates">;
const NOTHING: Saved = { rules: {}, daysOff: null, courierRates: [] };

/** في السجل: كل رقم باسمه كما يراه القارئ */
const describe = ({ rules, daysOff, courierRates }: Saved) => ({
  ...Object.fromEntries(
    WORK_RULE_CODES.map((code) => {
      const value = rules[code];
      return [WORK_RULES[code].label, value === undefined ? null : ruleShown(code, value)];
    }),
  ),
  "عمولة المندوب حسب المكان": ratesText(courierRates),
  "العطلة الأسبوعية": daysOff ? daysOff.map((day) => WEEKDAYS[day]).join("، ") || "لا توجد" : null,
});

const placeName = async (tx: Tx, branchId: number | null) =>
  branchId === null ? "الشركة كلها" : branchName(tx, branchId);

const here = (branchId: number | null) =>
  branchId === null ? isNull(workRules.branchId) : eq(workRules.branchId, branchId);

/** فرع جديد يبدأ بأرقام فرع يعمل، ثم تتغير وحدها. من بلا أرقام خاصة يتبع الشركة، فيتبعها هذا مثله */
export async function copyRules(
  tx: Tx,
  actor: Actor,
  { from, to }: { from: number; to: { id: number; name: string } },
  meta: RequestMeta,
): Promise<void> {
  await branchName(tx, from, "rulesFrom");
  const [saved] = await tx.select().from(workRules).where(here(from));
  if (!saved) return;
  const { rules, daysOff, courierRates } = saved;
  await tx.insert(workRules).values({ branchId: to.id, rules, daysOff, courierRates });
  await writeAudit(tx, meta, {
    actor,
    action: CHANGED,
    entity: { id: to.id, label: to.name },
    branchId: to.id,
    ...changes(describe(NOTHING), describe(saved)),
  });
}

const CODE_OF = new Map<string, WorkRule>(
  WORK_RULE_CODES.map((code) => [WORK_RULES[code].label, code]),
);

/**
 * آخر من غيّر كل رقم يسري هنا. يراه من يرى الرقم وإن لم يكن له سجل التغييرات، فيعرف من يسأل.
 * ما حدده الفرع لنفسه لا يغيّره تغيير الشركة بعده.
 */
async function lastChanges(
  tx: Tx,
  branchId: number | null,
  own: Saved["rules"],
): Promise<WorkRulesView["changes"]> {
  const read = (place: string) =>
    tx
      .selectDistinctOn([sql`1`], {
        label: sql<string>`changed.key`,
        at: auditLog.at,
        by: auditLog.actorName,
        before: sql<number | string | null>`${auditLog.before} -> changed.key`,
      })
      .from(auditLog)
      .innerJoin(sql`lateral jsonb_object_keys(${auditLog.after}) changed(key)`, sql`true`)
      .where(and(eq(auditLog.entityId, place), eq(auditLog.action, CHANGED)))
      .orderBy(sql`1`, sql`${auditLog.id} desc`);
  const [company, branch] = await elevated(tx, async () => [
    await read(COMPANY),
    branchId === null ? [] : await read(String(branchId)),
  ]);
  const last: Partial<Record<WorkRule, RuleChange>> = {};
  for (const { rows, forCompany } of [
    { rows: company, forCompany: true },
    { rows: branch, forCompany: false },
  ]) {
    for (const { label, at, by, before } of rows) {
      const code = CODE_OF.get(label);
      if (!code) continue;
      const other = last[code];
      if (other && own[code] === undefined && other.at > at.toISOString()) continue;
      last[code] = {
        at: at.toISOString(),
        by,
        forCompany,
        before: typeof before === "number" ? ruleValue(code, before) : before,
      };
    }
  }
  return last;
}

export class WorkRulesService {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  get(actor: Actor, branchId: number | null): Promise<WorkRulesView> {
    return this.#db.asActor(actor, async (tx) => {
      await placeName(tx, branchId);
      const [own] = await tx.select().from(workRules).where(here(branchId));
      const days = await tx
        .select()
        .from(holidays)
        .where(
          and(
            branchId === null
              ? isNull(holidays.branchId)
              : or(isNull(holidays.branchId), eq(holidays.branchId, branchId)),
            gte(holidays.day, isoDayOf(new Date())),
          ),
        )
        .orderBy(asc(holidays.day));
      const place = branchId === null ? null : await workplaceOf(tx, branchId);
      const [company] =
        branchId === null ? [] : await tx.select().from(workRules).where(here(null));
      return {
        rules: place?.rules ?? { ...INITIAL_WORK_RULES, ...own?.rules },
        daysOff: [...(place?.calendar.daysOff ?? own?.daysOff ?? [])],
        own: {
          rules: own?.rules ?? {},
          daysOff: own?.daysOff ?? null,
          courierRates: own?.courierRates ?? [],
        },
        defaults: { ...INITIAL_WORK_RULES, ...company?.rules },
        companyRates: company?.courierRates ?? [],
        changes: await lastChanges(tx, branchId, own?.rules ?? {}),
        holidays: days.map(({ id, day, name, branchId: at }) => ({
          id,
          day,
          name,
          forCompany: at === null,
        })),
      };
    });
  }

  /** كل الأرقام مرة واحدة. الناقص يعود إلى رقم الشركة */
  set(actor: Actor, input: z.output<typeof workRulesBody>, meta: RequestMeta): Promise<void> {
    const { branchId, courierRates, ...values } = input;
    return this.#change(
      actor,
      branchId,
      () => ({ ...values, ...(courierRates && { courierRates }) }),
      meta,
    );
  }

  /** رقم واحد، وما بقي كما هو ولو غيّره غيره الآن */
  setOne(actor: Actor, input: z.output<typeof workRuleBody>, meta: RequestMeta): Promise<void> {
    const { branchId, code, value, was } = input;
    const change = ({ rules }: Saved) => {
      const now = rules[code] ?? null;
      if (now !== was && now !== value) {
        throw new AppError(409, "rule_changed", "غيّره موظف آخر قبلك. راجع الرقم الآن ثم غيّره");
      }
      const { [code]: _, ...rest } = rules;
      return { rules: value === null ? rest : { ...rest, [code]: value } };
    };
    return this.#change(actor, branchId, change, meta);
  }

  setWeekend(actor: Actor, input: z.output<typeof weekendBody>, meta: RequestMeta): Promise<void> {
    const { branchId, daysOff } = input;
    return this.#change(actor, branchId, () => ({ daysOff }), meta);
  }

  setCourierRates(
    actor: Actor,
    input: z.output<typeof courierRatesBody>,
    meta: RequestMeta,
  ): Promise<void> {
    const { branchId, courierRates } = input;
    return this.#change(actor, branchId, () => ({ courierRates }), meta);
  }

  /** next يعيد ما يتغير وحده، وما لم يذكره يبقى */
  #change(
    actor: Actor,
    branchId: number | null,
    next: (before: Saved) => Partial<Saved>,
    meta: RequestMeta,
  ): Promise<void> {
    return this.#db.asActor(actor, async (tx) => {
      const label = await placeName(tx, branchId);
      // السطر موجود قبل قفله، فلا يكتب اثنان أول رقم للمكان نفسه معاً
      await tx.insert(workRules).values({ branchId, rules: {} }).onConflictDoNothing();
      const before = onlyRow(await tx.select().from(workRules).where(here(branchId)).for("update"));
      const values = next(before);
      const changed = changes(describe(before), describe({ ...before, ...values }));
      if (!changed) return;
      await tx
        .update(workRules)
        .set({ ...values, updatedAt: new Date() })
        .where(here(branchId));
      await writeAudit(tx, meta, {
        actor,
        action: CHANGED,
        entity: { id: branchId ?? COMPANY, label },
        branchId,
        ...changed,
      });
    });
  }

  addHoliday(actor: Actor, input: z.output<typeof holidayBody>, meta: RequestMeta) {
    return this.#db.asActor(actor, async (tx) => {
      const label = await placeName(tx, input.branchId);
      const { id } = onlyRow(await tx.insert(holidays).values(input).returning());
      await writeAudit(tx, meta, {
        actor,
        action: "holiday.added",
        entity: { id, label: input.name },
        branchId: input.branchId,
        after: { place: label, day: input.day },
      });
      return { id };
    });
  }

  removeHoliday(actor: Actor, id: number, meta: RequestMeta): Promise<void> {
    return this.#db.asActor(actor, async (tx) => {
      const [gone] = await tx.delete(holidays).where(eq(holidays.id, id)).returning();
      if (!gone) throw notFound("العطلة");
      await writeAudit(tx, meta, {
        actor,
        action: "holiday.removed",
        entity: { id, label: gone.name },
        branchId: gone.branchId,
        before: { place: await placeName(tx, gone.branchId), day: gone.day },
      });
    });
  }
}
