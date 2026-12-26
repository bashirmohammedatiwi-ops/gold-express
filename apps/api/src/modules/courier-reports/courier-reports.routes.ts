/** بلاغات المندوبين: من هاتف صاحبها، وأمام من يرد عليها في الفرع */
import {
  courierReportBody,
  courierReportSchema,
  courierReportsQuery,
  idParam,
  ownReportSchema,
  reportAnswerBody,
} from "@dahab/shared";
import { z } from "zod";
import { actorOf, allow, metaOf } from "../../http/guards.ts";
import { done, type Module, ok } from "../../http/module.ts";
import { OperationsService } from "../shipments/operations.service.ts";
import { CourierReportsService } from "./reports.service.ts";

export const courierReportsModule: Module = {
  name: "courier-reports",
  register(app, { db, events }) {
    const reports = new CourierReportsService(db, new OperationsService(db, events));
    const answers = allow("couriers.supervise", "cases.decide");

    app.post(
      "/api/courier-app/reports",
      {
        onRequest: allow("shipments.carry"),
        schema: { body: courierReportBody, response: { 200: ownReportSchema } },
      },
      async (request) => reports.receive(actorOf(request), request.body),
    );
    app.get(
      "/api/courier-reports",
      {
        onRequest: answers,
        schema: {
          querystring: courierReportsQuery,
          response: { 200: z.array(courierReportSchema) },
        },
      },
      async (request) => reports.list(actorOf(request), request.query),
    );
    app.post(
      "/api/courier-reports/:id/answer",
      {
        onRequest: answers,
        schema: { params: idParam, body: reportAnswerBody, response: { 200: ok } },
      },
      async (request) => {
        const { params, body } = request;
        await reports.answer(actorOf(request), params.id, body.answer, metaOf(request));
        return done;
      },
    );
  },
};
