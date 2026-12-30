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
import { allow, metaOf } from "../../http/guards.ts";
import { done, type Module, ok } from "../../http/module.ts";
import { reportAbsent } from "../cash/absence.ts";
import { moneyHeaders, moneyReader } from "../money/money-reader.ts";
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
        schema: {
          headers: moneyHeaders,
          querystring: boxCheckListQuery,
          response: { 200: boxCheckListSchema },
        },
      },
      async (request, reply) => checks.list(moneyReader(request, reply), request.query),
    );
    app.post(
      "/api/box-checks",
      {
        onRequest: allow("cash.receive"),
        schema: { headers: moneyHeaders, body: boxCheckBody, response: { 200: boxCheckSchema } },
      },
      async (request, reply) =>
        checks.count(moneyReader(request, reply), request.body, metaOf(request)),
    );
    app.post(
      "/api/box-checks/:id/accept",
      {
        onRequest: allow("cash.receive"),
        schema: {
          headers: moneyHeaders,
          params: idParam,
          body: boxCheckAcceptBody,
          response: { 200: boxCheckSchema },
        },
      },
      async (request, reply) => {
        const { params, body } = request;
        return checks.accept(moneyReader(request, reply), params.id, body.note, metaOf(request));
      },
    );

    app.post(
      "/api/box-checks/:id/undo",
      {
        onRequest: allow("cash.receive", "cash.approve"),
        schema: {
          headers: moneyHeaders,
          params: idParam,
          body: boxCheckUndoBody,
          response: { 200: boxCheckSchema },
        },
      },
      async (request, reply) => {
        const { params, body } = request;
        return undoCheck(db, moneyReader(request, reply), params.id, body.note, metaOf(request));
      },
    );

    app.post(
      "/api/absent-boxes",
      {
        onRequest: allow("cash.approve"),
        schema: { headers: moneyHeaders, body: absentBoxBody, response: { 200: boxCheckSchema } },
      },
      async (request, reply) => absent.count(moneyReader(request, reply), request.body),
    );
    app.get(
      "/api/box-witness",
      {
        onRequest: allow(...WITNESSES),
        schema: { headers: moneyHeaders, response: { 200: z.array(boxCheckSchema) } },
      },
      async (request, reply) => absent.toWitness(moneyReader(request, reply)),
    );
    app.post(
      "/api/box-checks/:id/witness",
      {
        onRequest: allow(...WITNESSES),
        schema: {
          headers: moneyHeaders,
          params: idParam,
          body: boxWitnessBody,
          response: { 200: boxCheckSchema },
        },
      },
      async (request, reply) => {
        const { params, body } = request;
        return absent.witness(moneyReader(request, reply), params.id, body, metaOf(request));
      },
    );

    app.get(
      "/api/box-moves",
      {
        onRequest: allow("money.read"),
        schema: {
          headers: moneyHeaders,
          querystring: boxMoveListQuery,
          response: { 200: boxMoveListSchema },
        },
      },
      async (request, reply) => flags.moves(moneyReader(request, reply), request.query),
    );
    app.get(
      "/api/box-flags",
      {
        onRequest: allow(...SEES),
        schema: {
          headers: moneyHeaders,
          querystring: boxFlagListQuery,
          response: { 200: boxFlagListSchema },
        },
      },
      async (request, reply) => flags.list(moneyReader(request, reply), request.query),
    );
    app.post(
      "/api/box-flags",
      {
        onRequest: allow("cash.approve"),
        schema: { headers: moneyHeaders, body: boxFlagBody, response: { 200: ok } },
      },
      async (request, reply) => {
        await flags.flag(moneyReader(request, reply), request.body, metaOf(request));
        return done;
      },
    );
    app.post(
      "/api/box-flags/:id/explain",
      {
        onRequest: allow("cash.receive"),
        schema: {
          headers: moneyHeaders,
          params: idParam,
          body: boxFlagExplainBody,
          response: { 200: ok },
        },
      },
      async (request, reply) => {
        const { params, body } = request;
        await flags.explain(
          moneyReader(request, reply),
          params.id,
          body.explanation,
          metaOf(request),
        );
        return done;
      },
    );
    app.post(
      "/api/box-flags/:id/clear",
      {
        onRequest: allow("cash.approve"),
        schema: { headers: moneyHeaders, params: idParam, response: { 200: ok } },
      },
      async (request, reply) => {
        await flags.clear(moneyReader(request, reply), request.params.id, metaOf(request));
        return done;
      },
    );

    app.get(
      "/api/branch-day",
      {
        onRequest: allow(...SEES),
        schema: {
          headers: moneyHeaders,
          querystring: branchDayQuery,
          response: { 200: branchDayNowSchema },
        },
      },
      async (request, reply) => days.now(moneyReader(request, reply), request.query.branchId),
    );
    app.get(
      "/api/branch-days",
      {
        onRequest: allow(...SEES),
        schema: {
          headers: moneyHeaders,
          querystring: branchDayListQuery,
          response: { 200: branchDayListSchema },
        },
      },
      async (request, reply) => days.list(moneyReader(request, reply), request.query),
    );
    app.post(
      "/api/branch-days",
      {
        onRequest: allow("cash.approve"),
        schema: { headers: moneyHeaders, body: branchDayBody, response: { 200: branchDaySchema } },
      },
      async (request, reply) =>
        days.close(moneyReader(request, reply), request.body, metaOf(request)),
    );
    app.post(
      "/api/couriers/:courierId/absence",
      {
        onRequest: allow("differences.decide"),
        schema: {
          headers: moneyHeaders,
          params: courierParam,
          body: absenceBody,
          response: { 200: ok },
        },
      },
      async (request, reply) => {
        const { params, body } = request;
        await reportAbsent(
          db,
          moneyReader(request, reply),
          params.courierId,
          body.note,
          metaOf(request),
        );
        return done;
      },
    );
  },
};
