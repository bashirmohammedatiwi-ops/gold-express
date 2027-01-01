/** ما طبعه موظفونا: يُسجَّل كما يسجّله التاجر، فلا يرى في بوابته «بلا ملصق» وملصقه بيد المندوب */
import { counted, labelsPrintedBody, waitingLabelsQuery, waitingLabelsSchema } from "@dahab/shared";
import { and, asc, eq, inArray, isNull, type SQL } from "drizzle-orm";
import type { Db, Tx } from "../../db/client.ts";
import { shipments } from "../../db/schema/index.ts";
import { actorOf, allow, metaOf } from "../../http/guards.ts";
import { allowMember, memberOf } from "../../http/member-guard.ts";
import { type App, done, ok } from "../../http/module.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { notFound } from "../../lib/errors.ts";
import { shipmentsInScope, shipmentsOfMember } from "../../lib/scope.ts";
import { PRINTERS } from "../merchant-shipments/own-shipment-view.ts";
import { SHIPMENT_LOCK } from "../shipments/shipment-row.ts";

export function printedLabelRoutes(app: App, db: Db): void {
  const schema = {
    querystring: waitingLabelsQuery,
    response: { 200: waitingLabelsSchema },
  };
  app.get(
    "/api/labels/waiting",
    { onRequest: allow("shipments.read"), schema },
    async (request) => {
      const actor = actorOf(request);
      const { numbers } = request.query;
      return db.asActor(actor, (tx) => waitingLabels(tx, numbers, shipmentsInScope(actor)));
    },
  );
  app.get(
    "/api/merchant-app/labels/waiting",
    { onRequest: allowMember(...PRINTERS), schema },
    async (request) => {
      const member = memberOf(request);
      const { numbers } = request.query;
      return db.asMember(member, (tx) => waitingLabels(tx, numbers, shipmentsOfMember(member)));
    },
  );
  app.post(
    "/api/labels/printed",
    {
      onRequest: allow("shipments.write", "shipments.store"),
      schema: { body: labelsPrintedBody, response: { 200: ok } },
    },
    async (request) => {
      const actor = actorOf(request);
      await db.asActor(actor, (tx) =>
        markPrinted(tx, actor, request.body.numbers, metaOf(request)),
      );
      return done;
    },
  );
}

/** وما أبقاه التاجر عنده منها: يُطبع برقمه، ثم يعيده للمندوب وملصقه عليه */
const IS_WAITING = and(eq(shipments.status, "new"), isNull(shipments.labelPrintedAt));

/** ما بقي منها بلا ملصق. الباقي طُبع من قبل أو استلمناه، فلا يُسأل عنه أحد */
async function waitingLabels(tx: Tx, numbers: readonly string[], mine: SQL | undefined) {
  const rows = await tx
    .select({ number: shipments.number })
    .from(shipments)
    .where(and(inArray(shipments.number, numbers), mine, IS_WAITING))
    .orderBy(asc(shipments.id));
  return { numbers: rows.map(({ number }) => number) };
}

async function markPrinted(
  tx: Tx,
  actor: Actor,
  asked: readonly string[],
  meta: RequestMeta,
): Promise<void> {
  const numbers = [...new Set(asked)];
  const mine = and(inArray(shipments.number, numbers), shipmentsInScope(actor));
  const rows = await tx
    .select()
    .from(shipments)
    .where(mine)
    .orderBy(asc(shipments.id))
    .for(SHIPMENT_LOCK);
  if (rows.length < numbers.length) throw notFound("بعض الشحنات");
  // ما استلمناه بين الطباعة والجواب لا يهم ملصقه، فلا يُرفض الباقي بسببه
  const fresh = rows.filter((row) => row.status === "new" && row.labelPrintedAt === null);
  const [first] = fresh;
  if (!first) return;
  const ids = fresh.map(({ id }) => id);
  await tx.update(shipments).set({ labelPrintedAt: new Date() }).where(inArray(shipments.id, ids));
  await writeAudit(tx, meta, {
    ...{ actor, action: "shipment.labels_printed", branchId: first.originBranchId },
    entity: {
      id: first.number,
      label:
        fresh.length === 1
          ? (first.recipientName ?? first.number)
          : counted(fresh.length, "shipment"),
    },
    after: { numbers: fresh.map(({ number }) => number).join("، ") },
  });
}
