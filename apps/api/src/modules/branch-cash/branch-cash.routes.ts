/** نقد الفرع في يومه: جرد الصناديق، وملاحظات المدير، وإقفال اليوم */
import {
  absenceBody,
  absentBoxBody,
  boxCheckAcceptBody,
  boxCheckBody,
  boxCheckListQuery,
  boxCheckListSchema,
  boxCheckSchema,
  boxCheckUndoBody,
  boxFlagBody,
  boxFlagExplainBody,
  boxFlagListQuery,
  boxFlagListSchema,
  boxMoveListQuery,
  boxMoveListSchema,
  boxWitnessBody,
  branchDayBody,
  branchDayListQuery,
  branchDayListSchema,
  branchDayNowSchema,
  branchDayQuery,
  branchDaySchema,
  courierParam,
  idParam,
  type Permission,
} from "@dahab/shared";
import { z } from "zod";
import { actorOf, allow, metaOf } from "../../http/guards.ts";
import { done, type Module, ok } from "../../http/module.ts";
import { reportAbsent } from "../cash/absence.ts";
import { AbsentBoxService } from "./absent-box.service.ts";
import { BoxChecksService } from "./box-checks.service.ts";
import { BoxFlagsService } from "./box-flags.service.ts";
import { undoCheck } from "./box-undo.ts";
import { branchCashExports } from "./branch-cash.exports.ts";
import { BranchDaysService } from "./branch-days.service.ts";

const SEES: [Permission, ...Permission[]] = ["cash.receive", "cash.approve", "money.read"];

const WITNESSES: [Permission, ...Permission[]] = [
  "cash.receive",
  "cash.approve",
  "couriers.witness",
];

export const branchCashModule: Module = {
  name: "branch-cash",
  register(app, { db, exporter }) {
    const checks = new BoxChecksService(db);
    const absent = new AbsentBoxService(db);
    const flags = new BoxFlagsService(db);
    const days = new BranchDaysService(db);
    branchCashExports(app, exporter, { checks, flags, days });

    app.get(
      "/api/box-checks",
      {
        onRequest: allow(...SEES),
        schema: { querystring: boxCheckListQuery, response: { 200: boxCheckListSchema } },
      },
      async (request) => checks.list(actorOf(request), request.query),
    );
    app.post(
      "/api/box-checks",
      {
        onRequest: allow("cash.receive"),
        schema: { body: boxCheckBody, response: { 200: boxCheckSchema } },
      },
      async (request) => checks.count(actorOf(request), request.body, metaOf(request)),
    );
    app.post(
      "/api/box-checks/:id/accept",
      {
        onRequest: allow("cash.receive"),
        schema: { params: idParam, body: boxCheckAcceptBody, response: { 200: boxCheckSchema } },
      },
      async (request) => {
        const { params, body } = request;
        return checks.accept(actorOf(request), params.id, body.note, metaOf(request));
      },
    );

    app.post(
      "/api/box-checks/:id/undo",
      {
        onRequest: allow("cash.receive", "cash.approve"),
        schema: { params: idParam, body: boxCheckUndoBody, response: { 200: boxCheckSchema } },
      },
      async (request) => {
        const { params, body } = request;
        return undoCheck(db, actorOf(request), params.id, body.note, metaOf(request));
      },
    );

    app.post(
      "/api/absent-boxes",
      {
        onRequest: allow("cash.approve"),
        schema: { body: absentBoxBody, response: { 200: boxCheckSchema } },
      },
      async (request) => absent.count(actorOf(request), request.body),
    );
    app.get(
      "/api/box-witness",
      { onRequest: allow(...WITNESSES), schema: { response: { 200: z.array(boxCheckSchema) } } },
      async (request) => absent.toWitness(actorOf(request)),
    );
    app.post(
      "/api/box-checks/:id/witness",
      {
        onRequest: allow(...WITNESSES),
        schema: { params: idParam, body: boxWitnessBody, response: { 200: boxCheckSchema } },
      },
      async (request) => {
        const { params, body } = request;
        return absent.witness(actorOf(request), params.id, body, metaOf(request));
      },
    );

    app.get(
      "/api/box-moves",
      {
        onRequest: allow("money.read"),
        schema: { querystring: boxMoveListQuery, response: { 200: boxMoveListSchema } },
      },
      async (request) => flags.moves(actorOf(request), request.query),
    );
    app.get(
      "/api/box-flags",
      {
        onRequest: allow(...SEES),
        schema: { querystring: boxFlagListQuery, response: { 200: boxFlagListSchema } },
      },
      async (request) => flags.list(actorOf(request), request.query),
    );
    app.post(
      "/api/box-flags",
      { onRequest: allow("cash.approve"), schema: { body: boxFlagBody, response: { 200: ok } } },
      async (request) => {
        await flags.flag(actorOf(request), request.body, metaOf(request));
        return done;
      },
    );
    app.post(
      "/api/box-flags/:id/explain",
      {
        onRequest: allow("cash.receive"),
        schema: { params: idParam, body: boxFlagExplainBody, response: { 200: ok } },
      },
      async (request) => {
        const { params, body } = request;
        await flags.explain(actorOf(request), params.id, body.explanation, metaOf(request));
        return done;
      },
    );
    app.post(
      "/api/box-flags/:id/clear",
      { onRequest: allow("cash.approve"), schema: { params: idParam, response: { 200: ok } } },
      async (request) => {
        await flags.clear(actorOf(request), request.params.id, metaOf(request));
        return done;
      },
    );

    app.get(
      "/api/branch-day",
      {
        onRequest: allow(...SEES),
        schema: { querystring: branchDayQuery, response: { 200: branchDayNowSchema } },
      },
      async (request) => days.now(actorOf(request), request.query.branchId),
    );
    app.get(
      "/api/branch-days",
      {
        onRequest: allow(...SEES),
        schema: { querystring: branchDayListQuery, response: { 200: branchDayListSchema } },
      },
      async (request) => days.list(actorOf(request), request.query),
    );
    app.post(
      "/api/branch-days",
      {
        onRequest: allow("cash.approve"),
        schema: { body: branchDayBody, response: { 200: branchDaySchema } },
      },
      async (request) => days.close(actorOf(request), request.body, metaOf(request)),
    );
    app.post(
      "/api/couriers/:courierId/absence",
      {
        onRequest: allow("differences.decide"),
        schema: { params: courierParam, body: absenceBody, response: { 200: ok } },
      },
      async (request) => {
        const { params, body } = request;
        await reportAbsent(db, actorOf(request), params.courierId, body.note, metaOf(request));
        return done;
      },
    );
  },
};
