/** تقارير المال: الأرباح، والمركز المالي، وحساب الفروع مع الإدارة، وكشف كل صندوق. قراءة كلها */
import {
  boxListQuery,
  boxListSchema,
  boxStatementQuery,
  boxStatementSchema,
  idParam,
  positionAccountsQuery,
  positionAccountsSchema,
  positionDayQuery,
  positionSchema,
  profitLinesQuery,
  profitLinesSchema,
  profitQuery,
  profitReportSchema,
  REPORTS,
  settlementStatementQuery,
  settlementStatementSchema,
  settlementsQuery,
  settlementsSchema,
} from "@dahab/shared";
import { actorOf, allow } from "../../http/guards.ts";
import type { Module } from "../../http/module.ts";
import { moneyHeaders, moneyReader } from "../money/money-reader.ts";
import { boxesOf, boxStatement } from "./box-statement.ts";
import { moneyReportExports } from "./money-reports.exports.ts";
import { positionAccounts, positionOf } from "./position.ts";
import { profitLinesOf, profitReport } from "./profits.ts";
import { settlementStatement, settlementsReport } from "./settlements.ts";

export const moneyReportsModule: Module = {
  name: "money-reports",
  register(app, { db, exporter }) {
    moneyReportExports(app, exporter, db);

    app.get(
      "/api/reports/profits",
      {
        onRequest: allow(...REPORTS.profits.permissions),
        schema: {
          headers: moneyHeaders,
          querystring: profitQuery,
          response: { 200: profitReportSchema },
        },
      },
      async (request, reply) => profitReport(db, moneyReader(request, reply), request.query),
    );
    app.get(
      "/api/reports/profits/lines",
      {
        onRequest: allow(...REPORTS.profits.permissions),
        schema: { querystring: profitLinesQuery, response: { 200: profitLinesSchema } },
      },
      async (request) => profitLinesOf(db, actorOf(request), request.query),
    );
    app.get(
      "/api/reports/position",
      {
        onRequest: allow(...REPORTS.position.permissions),
        schema: {
          headers: moneyHeaders,
          querystring: positionDayQuery,
          response: { 200: positionSchema },
        },
      },
      async (request, reply) => positionOf(db, moneyReader(request, reply), request.query.day),
    );
    app.get(
      "/api/reports/position/accounts",
      {
        onRequest: allow(...REPORTS.position.permissions),
        schema: { querystring: positionAccountsQuery, response: { 200: positionAccountsSchema } },
      },
      async (request) => positionAccounts(db, actorOf(request), request.query),
    );
    app.get(
      "/api/reports/settlements",
      {
        onRequest: allow(...REPORTS.settlements.permissions),
        schema: {
          headers: moneyHeaders,
          querystring: settlementsQuery,
          response: { 200: settlementsSchema },
        },
      },
      async (request, reply) => settlementsReport(db, moneyReader(request, reply), request.query),
    );
    app.get(
      "/api/reports/settlements/statement",
      {
        onRequest: allow(...REPORTS.settlements.permissions),
        schema: {
          querystring: settlementStatementQuery,
          response: { 200: settlementStatementSchema },
        },
      },
      async (request) => settlementStatement(db, actorOf(request), request.query),
    );
    app.get(
      "/api/boxes",
      {
        onRequest: allow("money.read", "cash.receive"),
        schema: { querystring: boxListQuery, response: { 200: boxListSchema } },
      },
      async (request) => boxesOf(db, actorOf(request), request.query),
    );
    app.get(
      "/api/boxes/:id/statement",
      {
        onRequest: allow("money.read", "cash.receive"),
        schema: {
          params: idParam,
          querystring: boxStatementQuery,
          response: { 200: boxStatementSchema },
        },
      },
      async (request) => boxStatement(db, actorOf(request), request.params.id, request.query),
    );
  },
};
