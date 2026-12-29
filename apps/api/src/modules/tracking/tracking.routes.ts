/** صفحة الزبون، بلا حساب ولا دخول: الرابط الطويل وحده يفتحها */
import {
  isDelivered,
  numberParam,
  type Tracking,
  trackDayBody,
  trackingSchema,
  trackMessagesBody,
  trackParam,
  trackPlaceBody,
  trackQuery,
  trackReceiptBody,
  trackReportBody,
  trackReportParam,
  trackReportSentSchema,
  trackStepBody,
} from "@dahab/shared";
import type { FastifyReply } from "fastify";
import { z } from "zod";
import type { Config } from "../../config.ts";
import type { Db, Tx } from "../../db/client.ts";
import { actorOf, allow, metaOf } from "../../http/guards.ts";
import { type App, done, type Module, ok } from "../../http/module.ts";
import { AppError } from "../../lib/errors.ts";
import { ChangeWriter } from "../changes/change-writer.ts";
import { messagesOnAt } from "../messages/phone-switch.ts";
import { isStopped, setStop } from "../messages/stops.service.ts";
import { OperationsService } from "../shipments/operations.service.ts";
import type { ShipmentRow } from "../shipments/shipment-row.ts";
import { receiptOf } from "./receipt.ts";
import { TEST_NUMBER, viewTest } from "./test-tracked.ts";
import { report, takeStep } from "./track-reports.ts";
import { chooseDay, forgetMerchantPlace, savePlace } from "./track-requests.ts";
import { viewTracked } from "./track-view.ts";
import { assertOwner, changeTracked, readTracked, reopenLink } from "./tracked.ts";

const BASE = "/api/track/:token";

export const trackingModule: Module = {
  name: "tracking",
  register(app, { db, config, events, renderer }) {
    const writer = new ChangeWriter(events, new OperationsService(db, events));
    events.onShipment(forgetMerchantPlace);
    app.get(
      BASE,
      {
        schema: { params: trackParam, querystring: trackQuery, response: { 200: trackingSchema } },
      },
      async (request, reply): Promise<Tracking> => {
        const { token } = request.params;
        keepPrivate(reply);
        if (TEST_NUMBER.test(token)) return viewTest(db, token);
        return readTracked(db, token, async (tx, row) => ({
          ...(await viewTracked(tx, row, request.query.keys)),
          messages: await messagesTo(tx, config, row),
        }));
      },
    );
    app.put(
      `${BASE}/place`,
      { schema: { params: trackParam, body: trackPlaceBody, response: { 200: ok } } },
      async (request) => {
        await changeTracked(db, request.params.token, (tx, row) =>
          savePlace(tx, row, request.body),
        );
        return done;
      },
    );
    app.post(
      `${BASE}/day`,
      { schema: { params: trackParam, body: trackDayBody, response: { 200: ok } } },
      async (request) => {
        await changeTracked(db, request.params.token, (tx, row) =>
          chooseDay(tx, writer, row, request.body),
        );
        return done;
      },
    );
    reportRoutes(app, db);
    app.post(
      `${BASE}/messages`,
      { schema: { params: trackParam, body: trackMessagesBody, response: { 200: ok } } },
      async (request) => {
        const { stop } = request.body;
        await readTracked(db, request.params.token, (tx, row) =>
          setStop(tx, row.recipientPhone, stop, "customer"),
        );
        return done;
      },
    );
    app.post(
      "/api/shipments/:number/tracking-link/reopen",
      {
        onRequest: allow("shipments.follow_up", "tickets.work"),
        schema: { params: numberParam, response: { 200: ok } },
      },
      async (request) => {
        await reopenLink(db, actorOf(request), request.params.number, metaOf(request));
        return done;
      },
    );
    app.post(
      `${BASE}/receipt`,
      { schema: { params: trackParam, body: trackReceiptBody, response: { 200: z.any() } } },
      async (request, reply) => {
        const { token } = request.params;
        await assertOwner(db, token, request.body.digits);
        const { document, number } = await readTracked(db, token, async (tx, row) => {
          if (!isDelivered(row.status)) {
            throw new AppError(409, "not_delivered", "الإيصال بعد التسليم. حدّث الصفحة");
          }
          return { document: await receiptOf(tx, row), number: row.number };
        });
        const { bytes } = await renderer.render(document, "pdf");
        keepPrivate(reply);
        return reply
          .type("application/pdf")
          .header("Content-Disposition", `attachment; filename="receipt-${number}.pdf"`)
          .send(bytes);
      },
    );
  },
};

function reportRoutes(app: App, db: Db): void {
  app.post(
    `${BASE}/reports`,
    {
      schema: {
        params: trackParam,
        body: trackReportBody,
        response: { 200: trackReportSentSchema },
      },
    },
    async (request) => {
      const { token } = request.params;
      await assertOwner(db, token, request.body.digits);
      const key = await changeTracked(db, token, (tx, row) =>
        report(tx, row, request.body, metaOf(request)),
      );
      return { key };
    },
  );
  app.post(
    `${BASE}/reports/:key/steps`,
    { schema: { params: trackReportParam, body: trackStepBody, response: { 200: ok } } },
    async (request) => {
      const { token, key } = request.params;
      await changeTracked(db, token, (tx, row) =>
        takeStep(tx, row, key, request.body, metaOf(request)),
      );
      return done;
    },
  );
}

async function messagesTo(tx: Tx, config: Config, row: ShipmentRow) {
  if (!(await messagesOnAt(tx, config, row.currentBranchId))) return null;
  return (await isStopped(tx, row.recipientPhone)) ? ("stopped" as const) : ("on" as const);
}

/** حال شحنة شخص بعينه: لا تُحفظ في طريقها إليه */
const keepPrivate = (reply: FastifyReply) => reply.header("cache-control", "no-store");
