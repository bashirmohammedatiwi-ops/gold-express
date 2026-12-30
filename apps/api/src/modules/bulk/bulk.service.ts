/** عمل واحد على شحنات كثيرة، كل منها في معاملة وحدها: ما يُرفض لا يوقف غيره */
import {
  ASSIGN_QUESTIONS,
  BULK_ACTIONS,
  type BulkResult,
  type bulkBody,
  can,
  isoDayOf,
} from "@dahab/shared";
import type { z } from "zod";
import type { Db, Tx } from "../../db/client.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { AppError, forbidden, fromDatabase } from "../../lib/errors.ts";
import { assignPicked, type Target, targetFor } from "../dispatch/assign-picked.ts";
import type { OperationsService } from "../shipments/operations.service.ts";

type Body = z.output<typeof bulkBody>;
type Item = BulkResult["items"][number];

interface Log {
  warn: (error: unknown, message: string) => void;
  error: (error: unknown) => void;
}
export interface Run {
  meta: RequestMeta;
  log: Log;
  isPreview: boolean;
}

/** نجحت كلها، فنتراجع عنها: المعاينة تنفذ ثم لا تحفظ */
class Undo extends Error {}

/** needs_answer يحله اتصال بالزبون أو التاجر، والباقي موافقة من ينفذ */
const WAITS: readonly string[] = [...Object.keys(ASSIGN_QUESTIONS), "needs_answer"];

export class BulkService {
  readonly #db: Db;
  readonly #operations: OperationsService;

  constructor(db: Db, operations: OperationsService) {
    this.#db = db;
    this.#operations = operations;
  }

  async run(actor: Actor, body: Body, run: Run): Promise<BulkResult> {
    if (!can(actor, BULK_ACTIONS[body.action].permission)) throw forbidden();
    const target = await this.#targetOf(actor, body);
    const items: Item[] = [];
    for (const item of body.items) {
      items.push(await this.#one(actor, body, item, target, run));
    }
    if (!target) return { items, courier: null };
    const { courierId, courierName, load, before, added } = target;
    return { items, courier: { courierId, courierName, load, before, after: before + added } };
  }

  #targetOf(actor: Actor, { action, courierId, day }: Body): Promise<Target> | null {
    if (action !== "assign" || !courierId) return null;
    return this.#db.asActor(actor, (tx) =>
      targetFor(tx, actor, courierId, day ?? isoDayOf(new Date())),
    );
  }

  async #one(
    actor: Actor,
    body: Body,
    item: Body["items"][number],
    target: Target | null,
    { meta, log, isPreview }: Run,
  ): Promise<Item> {
    const { number } = item;
    let assigned = false;
    // إذا ضاع الرد وأُعيد الطلب، يرجع النجاح نفسه دون إضافة شحنة محسوبة في before.
    const success = (): Item => {
      if (target && assigned) target.added += 1;
      return { number, outcome: "changes", code: null, message: null };
    };
    try {
      await this.#db.asActor(actor, async (tx) => {
        assigned = await this.#act(tx, actor, body, item, target, meta);
        if (isPreview) throw new Undo();
      });
      return success();
    } catch (error) {
      if (error instanceof Undo) return success();
      const known = error instanceof AppError ? error : fromDatabase(error, log);
      if (!known || known.status >= 500) {
        if (!known) log.error(error);
        const message = known?.message ?? "حدث خطأ عندنا. أعد المحاولة";
        return { number, outcome: "failed", code: known?.code ?? "internal", message };
      }
      const outcome = WAITS.includes(known.code) ? "waits" : "refused";
      return { number, outcome, code: known.code, message: known.message };
    }
  }

  async #act(
    tx: Tx,
    actor: Actor,
    { action, accepted, note }: Body,
    { number, requestId }: Body["items"][number],
    target: Target | null,
    meta: RequestMeta,
  ): Promise<boolean> {
    if (action === "assign") {
      if (!target) throw new Error("assigning needs a courier");
      return assignPicked(tx, actor, target, { number, requestId, accepted }, meta);
    }
    // المعاينة تسبق كتابة السبب، ولا يُحفظ منها شيء
    const input = { requestId, operation: action, note: note ?? "معاينة" };
    await this.#operations.performIn(tx, actor, number, input);
    return false;
  }
}
