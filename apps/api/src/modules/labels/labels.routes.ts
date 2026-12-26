/** ملصقات الشحنات للطباعة: من لوحتنا، ومن تطبيق التاجر قبل أن يصل المندوب */
import { LABELS_AT_ONCE, labelsQuery, ownLabelsQuery } from "@dahab/shared";
import { and, eq, inArray } from "drizzle-orm";
import type { FastifyReply } from "fastify";
import { shipments } from "../../db/schema/index.ts";
import { actorOf, allow } from "../../http/guards.ts";
import { allowMember, memberOf } from "../../http/member-guard.ts";
import type { Module } from "../../http/module.ts";
import { AppError, notFound } from "../../lib/errors.ts";
import { shipmentsInScope, shipmentsOfMember } from "../../lib/scope.ts";
import { inWorker, Turns } from "../../lib/turns.ts";
import { PRINTERS } from "../merchant-shipments/own-shipment-view.ts";
import { type Label, readLabels } from "./label-data.ts";

/** غير دور التنزيلات، فلا ينتظر من يغلّف طلباً ملفاً طويلاً يحضره غيره */
const MAX_WAITING = 40;

export const labelsModule: Module = {
  name: "labels",
  register(app, { db, config }) {
    const turns = new Turns(MAX_WAITING, "طباعة كثيرة الآن. حاول بعد دقيقة");
    const send = async (reply: FastifyReply, labels: Label[]) => {
      const file = await turns.take(() =>
        inWorker(new URL("./labels.worker.ts", import.meta.url), {
          labels,
          trackingBase: `${config.WEB_ORIGIN}/t/`,
        }),
      );
      return reply
        .type("application/pdf")
        .header("Content-Disposition", 'inline; filename="labels.pdf"')
        .header("Cache-Control", "no-store")
        .send(file);
    };
    const complete = (labels: Label[], numbers: readonly string[]) => {
      if (labels.length !== numbers.length) throw notFound("بعض الشحنات");
      return labels;
    };

    app.get(
      "/api/labels",
      { onRequest: allow("shipments.read"), schema: { querystring: labelsQuery } },
      async (request, reply) => {
        const actor = actorOf(request);
        const { numbers } = request.query;
        const mine = and(inArray(shipments.number, numbers), shipmentsInScope(actor));
        const labels = await db.asActor(actor, (tx) => readLabels(tx, mine, numbers.length));
        return send(reply, complete(labels, numbers));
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
        const { numbers, storeId } = request.query;
        const wanted = numbers
          ? inArray(shipments.number, numbers)
          : and(
              eq(shipments.status, "new"),
              storeId === undefined ? undefined : eq(shipments.storeId, storeId),
            );
        const labels = await db.asMember(member, (tx) =>
          readLabels(tx, and(wanted, shipmentsOfMember(member)), LABELS_AT_ONCE + 1),
        );
        if (numbers) return send(reply, complete(labels, numbers));
        if (labels.length > LABELS_AT_ONCE) {
          throw new AppError(409, "too_many", `أكثر من ${LABELS_AT_ONCE} ملصق. اطبعها على دفعات`);
        }
        if (labels.length === 0) throw new AppError(409, "nothing", "لا شحنات جاهزة للطباعة");
        return send(reply, labels);
      },
    );
  },
};
