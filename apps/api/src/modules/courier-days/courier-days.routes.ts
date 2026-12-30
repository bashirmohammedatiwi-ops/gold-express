/** يوم المندوب، وإعداد المندوبين وإجازاتهم */
import {
  acceptDayBody,
  closeDayBody,
  courierDaySchema,
  courierParam,
  courierPayBody,
  courierPaySchema,
  courierRowSchema,
  courierRowsQuery,
  courierSetupBody,
  dayNoteBody,
  idParam,
  leaveBody,
  leaveSchema,
  mainCourierBody,
  settleUnplacedBody,
  unplacedParam,
} from "@dahab/shared";
import { z } from "zod";
import { actorOf, allow, metaOf } from "../../http/guards.ts";
import { created, done, type Module, ok } from "../../http/module.ts";
import { OperationsService } from "../shipments/operations.service.ts";
import { courierDayExports } from "./courier-days.exports.ts";
import { CourierDaysService, followDays } from "./courier-days.service.ts";
import { courierPay, setCourierPay } from "./courier-pay.ts";
import { CouriersService } from "./couriers.service.ts";
import { setMainCourier } from "./main-courier.ts";

export const courierDaysModule: Module = {
  name: "courier-days",
  register(app, { db, events, exporter }) {
    const days = new CourierDaysService(db, new OperationsService(db, events));
    const couriers = new CouriersService(db);
    events.onShipment(followDays);
    courierDayExports(app, exporter, days, couriers);

    const watch = allow("branches.read", "couriers.witness", "couriers.supervise");

    app.get(
      "/api/couriers",
      {
        onRequest: watch,
        schema: { querystring: courierRowsQuery, response: { 200: z.array(courierRowSchema) } },
      },
      async (request) => couriers.list(actorOf(request), request.query.branchId),
    );
    app.put(
      "/api/couriers/:courierId/setup",
      {
        onRequest: allow("couriers.supervise"),
        schema: { params: courierParam, body: courierSetupBody, response: { 200: ok } },
      },
      async (request) => {
        const { params, body } = request;
        await couriers.setUp(actorOf(request), params.courierId, body, metaOf(request));
        return done;
      },
    );
    app.put(
      "/api/couriers/:courierId/main",
      {
        onRequest: allow("couriers.supervise"),
        schema: { params: courierParam, body: mainCourierBody, response: { 200: ok } },
      },
      async (request) => {
        const { params, body } = request;
        await setMainCourier(db, actorOf(request), params.courierId, body, metaOf(request));
        return done;
      },
    );
    app.get(
      "/api/couriers/:courierId/pay",
      {
        onRequest: allow("cash.approve"),
        schema: { params: courierParam, response: { 200: courierPaySchema } },
      },
      async (request) => courierPay(db, actorOf(request), request.params.courierId),
    );
    app.put(
      "/api/couriers/:courierId/pay",
      {
        onRequest: allow("cash.approve"),
        schema: { params: courierParam, body: courierPayBody, response: { 200: ok } },
      },
      async (request) => {
        const { params, body } = request;
        await setCourierPay(db, actorOf(request), params.courierId, body, metaOf(request));
        return done;
      },
    );
    app.get(
      "/api/courier-leaves",
      {
        onRequest: watch,
        schema: { querystring: courierRowsQuery, response: { 200: z.array(leaveSchema) } },
      },
      async (request) => couriers.leaves(actorOf(request), request.query.branchId),
    );
    app.post(
      "/api/couriers/:courierId/leaves",
      {
        onRequest: allow("couriers.supervise"),
        schema: { params: courierParam, body: leaveBody, response: { 201: created } },
      },
      async (request, reply) => {
        const { params, body } = request;
        const leave = await couriers.addLeave(
          actorOf(request),
          params.courierId,
          body,
          metaOf(request),
        );
        return reply.status(201).send(leave);
      },
    );
    app.delete(
      "/api/courier-leaves/:id",
      {
        onRequest: allow("couriers.supervise"),
        schema: { params: idParam, response: { 200: ok } },
      },
      async (request) => {
        await couriers.removeLeave(actorOf(request), request.params.id, metaOf(request));
        return done;
      },
    );

    app.get(
      "/api/couriers/:courierId/day",
      {
        // المندوب يفتح يومه هو، والسيرفر يفحص ذلك
        onRequest: allow(
          "branches.read",
          "couriers.witness",
          "couriers.supervise",
          "shipments.carry",
        ),
        schema: { params: courierParam, response: { 200: courierDaySchema } },
      },
      async (request) => days.get(actorOf(request), request.params.courierId),
    );
    app.post(
      "/api/couriers/:courierId/day/accept",
      {
        onRequest: allow("couriers.witness", "shipments.carry"),
        schema: { params: courierParam, body: acceptDayBody, response: { 200: courierDaySchema } },
      },
      async (request) => days.accept(actorOf(request), request.params.courierId, request.body),
    );
    app.post(
      "/api/couriers/:courierId/day/unplaced/:id/settle",
      {
        onRequest: allow("couriers.supervise"),
        schema: { params: unplacedParam, body: settleUnplacedBody, response: { 200: ok } },
      },
      async (request) => {
        await days.settle(actorOf(request), request.params, request.body.note, metaOf(request));
        return done;
      },
    );
    app.post(
      "/api/couriers/:courierId/day/close",
      {
        onRequest: allow("couriers.witness"),
        schema: { params: courierParam, body: closeDayBody, response: { 200: ok } },
      },
      async (request) => {
        const { params, body } = request;
        await days.close(actorOf(request), params.courierId, body, metaOf(request));
        return done;
      },
    );
    app.post(
      "/api/couriers/:courierId/day/reopen",
      {
        onRequest: allow("couriers.supervise"),
        schema: { params: courierParam, body: dayNoteBody, response: { 200: ok } },
      },
      async (request) => {
        const { params, body } = request;
        await days.reopen(actorOf(request), params.courierId, body.note, metaOf(request));
        return done;
      },
    );
  },
};
