/** من لا يريد رسائلنا: زبون من صفحة شحنته، أو موظف بطلب من اتصل بنا، أو صاحب حساب من تطبيقه */
import { type MessageStop, maskPhone, type OwnMessages } from "@dahab/shared";
import { desc, eq } from "drizzle-orm";
import { type Db, elevated, type Tx } from "../../db/client.ts";
import { messageStops } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import type { Member } from "../../lib/member.ts";
import { PAGE } from "../../lib/page.ts";
import { type MessageConfig, messagesOnAt } from "./phone-switch.ts";

type By = "customer" | "merchant" | Actor;

export class StopsService {
  readonly #db: Db;
  readonly #config: MessageConfig;

  constructor(db: Db, config: MessageConfig) {
    this.#db = db;
    this.#config = config;
  }

  /** الهاتف مخفي وسطه: الموقوفون من كل الشركة، ومن يعيد رقماً يكتبه كاملاً من صاحبه */
  list(
    actor: Actor,
    phone?: string,
    limit = PAGE,
  ): Promise<{ items: MessageStop[]; total: number }> {
    return this.#db.asActor(actor, async (tx) => {
      const rows = await tx
        .select()
        .from(messageStops)
        .where(phone ? eq(messageStops.phone, phone) : undefined)
        .orderBy(desc(messageStops.at))
        .limit(limit);
      return {
        items: rows.map((row) => ({
          ...{ phone: maskPhone(row.phone), by: row.by, byName: row.userName },
          at: row.at.toISOString(),
        })),
        total: await tx.$count(messageStops),
      };
    });
  }

  set(actor: Actor, phone: string, stop: boolean, meta: RequestMeta): Promise<void> {
    return this.#db.asActor(actor, async (tx) => {
      if (!(await setStop(tx, phone, stop, actor))) return;
      await writeAudit(tx, meta, {
        actor,
        action: stop ? "message.stopped" : "message.allowed",
        entity: { id: maskPhone(phone), label: maskPhone(phone) },
        branchId: actor.branchId,
      });
    });
  }

  own({ phone, branchId }: Member): Promise<OwnMessages> {
    return this.#db.asSystem(async (tx) => ({
      isStopped: (await messagesOnAt(tx, this.#config, branchId))
        ? await isStopped(tx, phone)
        : null,
    }));
  }

  /** صف باسم رقمه وحده، ولا يقرأ التاجر غيره */
  async setOwn({ phone }: Member, stop: boolean): Promise<OwnMessages> {
    await this.#db.asSystem((tx) => setStop(tx, phone, stop, "merchant"));
    return { isStopped: stop };
  }
}

export const isStopped = async (tx: Tx, phone: string): Promise<boolean> =>
  (await elevated(tx, () => tx.$count(messageStops, eq(messageStops.phone, phone)))) > 0;

/** false إذا كان كذلك من قبل: ضغطة ثانية، أو زميل سبقه */
export async function setStop(tx: Tx, phone: string, stop: boolean, by: By): Promise<boolean> {
  if (!stop) {
    const { rowCount } = await tx.delete(messageStops).where(eq(messageStops.phone, phone));
    return rowCount === 1;
  }
  const who =
    typeof by === "string"
      ? { by }
      : { by: "staff" as const, userId: by.id, userName: by.fullName };
  const { rowCount } = await tx
    .insert(messageStops)
    .values({ phone, ...who })
    .onConflictDoNothing();
  return rowCount === 1;
}
