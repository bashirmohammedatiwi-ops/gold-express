/** أرقام عمل الفروع وعطلها: ما يسري في كل مكان، ومن غيّره */
import {
  type holidayBody,
  INITIAL_WORK_RULES,
  isoDayOf,
  ratesText,
  ruleShown,
  WEEKDAYS,
  WORK_RULE_CODES,
  WORK_RULES,
  type WorkRulesView,
  type workRulesBody,
} from "@dahab/shared";
import { and, asc, eq, gte, isNull, or } from "drizzle-orm";
import type { z } from "zod";
import { type Db, onlyRow, type Tx } from "../../db/client.ts";
import { holidays, workRules } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { changes, writeAudit } from "../../lib/audit.ts";
import { notFound } from "../../lib/errors.ts";
import { workplaceOf } from "../../lib/workplace.ts";
import { branchName } from "../organization/branches.service.ts";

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
    action: "work_rules.updated",
    entity: { id: to.id, label: to.name },
    branchId: to.id,
    ...changes(describe(NOTHING), describe(saved)),
  });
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
      const [company] = await tx.select().from(workRules).where(here(null));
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
      return {
        rules: place?.rules ?? { ...INITIAL_WORK_RULES, ...own?.rules },
        daysOff: [...(place?.calendar.daysOff ?? own?.daysOff ?? [])],
        own: {
          rules: own?.rules ?? {},
          daysOff: own?.daysOff ?? null,
          courierRates: own?.courierRates ?? [],
        },
        companyRates: company?.courierRates ?? [],
        holidays: days.map(({ id, day, name, branchId: at }) => ({
          id,
          day,
          name,
          forCompany: at === null,
        })),
      };
    });
  }

  set(actor: Actor, input: z.output<typeof workRulesBody>, meta: RequestMeta): Promise<void> {
    return this.#db.asActor(actor, async (tx) => {
      const { branchId, ...values } = input;
      const label = await placeName(tx, branchId);
      const [before] = await tx.select().from(workRules).where(here(branchId));
      const saved = before ?? NOTHING;
      const next = { ...values, courierRates: values.courierRates ?? saved.courierRates };
      const changed = changes(describe(saved), describe(next));
      if (!changed) return;
      await tx
        .insert(workRules)
        .values({ branchId, ...next })
        .onConflictDoUpdate({
          target: workRules.branchId,
          set: { ...next, updatedAt: new Date() },
        });
      await writeAudit(tx, meta, {
        actor,
        action: "work_rules.updated",
        entity: { id: branchId ?? "company", label },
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
