/** ‎/v1/in/<رمز>‎ يستقبل الطلبات، وتطبيق التاجر يفتحه ويطابق حقوله */
import {
  API_BATCH,
  flatOrder,
  INTAKE_LIMITS,
  idParam,
  intakeAnswerSchema,
  intakeFieldsBody,
  intakeLinkSchema,
  intakeSchema,
  type SentOrder,
} from "@dahab/shared";
import { lt } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "../../../db/client.ts";
import { intakeOrders } from "../../../db/schema/index.ts";
import { metaOf } from "../../../http/guards.ts";
import { allowMember, memberOf } from "../../../http/member-guard.ts";
import { type App, done, ok } from "../../../http/module.ts";
import { batchTurns } from "../../../lib/batch-turns.ts";
import { intakeOwner } from "../../merchant-keys/key-auth.ts";
import { keyOf } from "../api-guard.ts";
import { ApiProblem } from "../api-problem.ts";
import type { IntakesService } from "./intakes.service.ts";
import type { OrderTaker } from "./order-taker.ts";
import { acceptAnyBody } from "./sent-body.ts";

const BODY_BYTES = 512 * 1024;
const at = "/api/merchant-app/keys/:id/intake";

/** لا مفتاح في الترويسة: أنظمة كثيرة لا تقبل إلا رابطاً، فالرمز فيه */
export function takeRoute(v1: App, db: Db, taker: OrderTaker): void {
  v1.register(async (intake: App) => {
    acceptAnyBody(intake);
    intake.post(
      "/in/:token",
      {
        bodyLimit: BODY_BYTES,
        schema: {
          hide: true,
          params: z.object({ token: z.string() }),
          response: { 200: intakeAnswerSchema },
        },
        onRequest: async (request) => {
          const { token } = request.params as { token: string };
          request.keyAuth = await intakeOwner(db, token, request.ip);
        },
      },
      async (request) => {
        const auth = keyOf(request);
        const sent = ordersIn(request.body);
        const takeAll = async () => {
          const answers: z.output<typeof intakeAnswerSchema>["orders"] = [];
          for (const order of sent) {
            const number = await taker.take(auth, order, request);
            answers.push({ status: number === null ? "waiting" : "created", number });
          }
          return answers;
        };
        const orders = await (sent.length > 1
          ? batchTurns.run(auth.member.merchantId, takeAll)
          : takeAll());
        const waiting = orders.filter(({ number }) => number === null).length;
        request.apiNote = `طلبات ${orders.length}، وبقي ينتظر ${waiting}`;
        return { orders };
      },
    );
  });
}

/** طلب واحد، أو قائمة طلبات. والفارغ تجربة وصول */
function ordersIn(body: unknown): SentOrder[] {
  const sent = Array.isArray(body) ? body : [body];
  if (sent.length > API_BATCH) throw new ApiProblem(422, "batch_size");
  return sent.map(flatOrder).filter((order) => Object.keys(order).length > 0);
}

export function intakeRoutes(app: App, intakes: IntakesService): void {
  const onRequest = allowMember("account.own");
  const params = idParam;
  const response = { 200: intakeSchema.nullable() };

  app.get(at, { onRequest, schema: { params, response } }, async (request) =>
    intakes.get(memberOf(request), request.params.id),
  );
  app.post(
    at,
    { onRequest, schema: { params, response: { 200: intakeLinkSchema } } },
    async (request, reply) => {
      reply.header("Cache-Control", "no-store");
      return intakes.open(memberOf(request), request.params.id, metaOf(request));
    },
  );
  app.put(
    at,
    { onRequest, schema: { params, body: intakeFieldsBody, response } },
    async (request) => intakes.save(memberOf(request), request.params.id, request.body, request),
  );
  app.post(`${at}/retry`, { onRequest, schema: { params, response } }, async (request) =>
    intakes.retry(memberOf(request), request.params.id, request),
  );
  app.post(
    `${at}/remove`,
    { onRequest, schema: { params, response: { 200: ok } } },
    async (request) => {
      await intakes.remove(memberOf(request), request.params.id, metaOf(request));
      return done;
    },
  );
}

export const deleteOldOrders = (db: Db): Promise<void> =>
  db.asSystem(async (tx) => {
    const before = new Date(Date.now() - INTAKE_LIMITS.days * 86_400_000);
    await tx.delete(intakeOrders).where(lt(intakeOrders.at, before));
  });
