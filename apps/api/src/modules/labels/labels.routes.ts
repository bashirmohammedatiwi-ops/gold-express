/** ملصقات الشحنات للطباعة: من لوحتنا، ومن تطبيق التاجر قبل أن يصل المندوب */
import { LABELS_AT_ONCE, labelsQuery, ownLabelsQuery } from "@dahab/shared";
import { and, eq, inArray } from "drizzle-orm";
import { shipments } from "../../db/schema/index.ts";
import { actorOf, allow } from "../../http/guards.ts";
import { allowMember, memberOf } from "../../http/member-guard.ts";
import type { Module } from "../../http/module.ts";
import { AppError, notFound } from "../../lib/errors.ts";
import { IS_READY, shipmentsInScope, shipmentsOfMember } from "../../lib/scope.ts";
import { PRINTERS } from "../merchant-shipments/own-shipment-view.ts";
import { type Label, readLabels } from "./label-data.ts";
import { sendLabels } from "./label-file.ts";
import { printedLabelRoutes } from "./printed-labels.ts";

export const labelsModule: Module = {
  name: "labels",
  register(app, { db, config }) {
    printedLabelRoutes(app, db);
    const complete = (labels: Label[], numbers: readonly string[]) => {
      if (labels.length !== numbers.length) throw notFound("بعض الشحنات");
      return labels;
    };

    app.get(
      "/api/labels",
      { onRequest: allow("shipments.read"), schema: { querystring: labelsQuery } },
      async (request, reply) => {
        const actor = actorOf(request);
        const { numbers, paper } = request.query;
        const mine = and(inArray(shipments.number, numbers), shipmentsInScope(actor));
        const labels = await db.asActor(actor, (tx) => readLabels(tx, mine, numbers.length));
        return sendLabels(reply, complete(labels, numbers), paper, config);
      },
    );
    app.get(
      "/api/merchant-app/labels",
      {
        onRequest: allowMember(...PRINTERS),
        schema: { querystring: ownLabelsQuery },
      },
      async (request, reply) => {
        const member = memberOf(request);
        const { numbers, storeId, paper } = request.query;
        const wanted = numbers
          ? inArray(shipments.number, numbers)
          : and(IS_READY, storeId === undefined ? undefined : eq(shipments.storeId, storeId));
        const labels = await db.asMember(member, (tx) =>
          readLabels(tx, and(wanted, shipmentsOfMember(member)), LABELS_AT_ONCE + 1),
        );
        if (numbers) return sendLabels(reply, complete(labels, numbers), paper, config);
        if (labels.length > LABELS_AT_ONCE) {
          throw new AppError(409, "too_many", `أكثر من ${LABELS_AT_ONCE} ملصق. اطبعها على دفعات`);
        }
        if (labels.length === 0) throw new AppError(409, "nothing", "لا شحنات جاهزة للطباعة");
        return sendLabels(reply, labels, paper, config);
      },
    );
  },
};
