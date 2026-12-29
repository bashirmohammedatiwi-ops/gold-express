/** نصوص رسائل الزبائن: واحدة لكل حال، تكتبها الإدارة العامة للشركة كلها */
import {
  MESSAGE_MOMENTS,
  type MessageMoment,
  type MessageTemplate,
  MOMENTS,
  type messageTemplateBody,
  momentStartsOn,
  textProblem,
} from "@dahab/shared";
import { and, eq, gte, sql } from "drizzle-orm";
import type { z } from "zod";
import type { Db, Tx } from "../../db/client.ts";
import { branchDays, messageTemplates } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { forbidden, invalidField } from "../../lib/errors.ts";
import { inBranches } from "../../lib/scope.ts";

export class TemplatesService {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  list(actor: Actor): Promise<MessageTemplate[]> {
    return this.#db.asActor(actor, async (tx) => {
      const saved = await tx.select().from(messageTemplates);
      const monthly = await monthlyCounts(tx, actor);
      return MESSAGE_MOMENTS.map((moment) => {
        const row = saved.find((one) => one.moment === moment);
        return {
          ...{ moment, text: row?.text ?? MOMENTS[moment].initial },
          isOn: row?.isOn ?? momentStartsOn(moment),
          monthly: monthly[moment] ?? null,
          updatedByName: row?.updatedByName ?? null,
          updatedAt: row?.updatedAt.toISOString() ?? null,
        };
      });
    });
  }

  save(
    actor: Actor,
    moment: MessageMoment,
    { text, isOn }: z.output<typeof messageTemplateBody>,
    meta: RequestMeta,
  ): Promise<void> {
    if (actor.scope !== "company") {
      throw forbidden("النص واحد للشركة كلها، وتكتبه الإدارة العامة");
    }
    const problem = textProblem(moment, text);
    if (problem) throw invalidField("text", problem);
    return this.#db.asActor(actor, async (tx) => {
      const before = await templateOf(tx, moment);
      const values = { text, isOn, updatedBy: actor.id, updatedByName: actor.fullName };
      await tx
        .insert(messageTemplates)
        .values({ moment, ...values })
        .onConflictDoUpdate({
          target: messageTemplates.moment,
          set: { ...values, updatedAt: new Date() },
        });
      await writeAudit(tx, meta, {
        actor,
        action: "message.template_saved",
        entity: { id: moment, label: MOMENTS[moment].label },
        before: { text: before.text, enabled: before.isOn },
        after: { text, enabled: isOn },
      });
    });
  }
}

/** ما لم تغيّره الإدارة له نصه الأولي */
export async function templateOf(tx: Tx, moment: MessageMoment) {
  const [row] = await tx
    .select({ text: messageTemplates.text, isOn: messageTemplates.isOn })
    .from(messageTemplates)
    .where(eq(messageTemplates.moment, moment));
  return row ?? { text: MOMENTS[moment].initial, isOn: momentStartsOn(moment) };
}

/** ما تعدّه أرقام الفروع اليومية وحده. الباقي لا يُقدَّر، فلا يُعرض رقم مخترع */
async function monthlyCounts(
  tx: Tx,
  actor: Actor,
): Promise<Partial<Record<MessageMoment, number>>> {
  const total = (column: keyof typeof COUNTED) =>
    sql<number>`coalesce(sum(${branchDays[COUNTED[column]]}), 0)::int`;
  const [counts] = await tx
    .select({
      new: total("new"),
      out: total("out"),
      failed: total("failed"),
      delivered: total("delivered"),
      returned: total("returned"),
    })
    .from(branchDays)
    .where(
      and(
        gte(branchDays.day, sql`(now() at time zone 'Asia/Baghdad')::date - 30`),
        inBranches(actor, branchDays.branchId),
      ),
    );
  return counts ?? {};
}
const COUNTED = {
  new: "created",
  out: "outForDelivery",
  failed: "failed",
  delivered: "delivered",
  returned: "returned",
} as const;
