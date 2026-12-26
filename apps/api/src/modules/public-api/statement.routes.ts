/** الرصيد والكشوف للقراءة وحدها: طلب المال وتغيير من يستلمه لا يكونان بمفتاح أبداً */
import {
  type ApiStatement,
  type ApiStatementLines,
  apiBalanceSchema,
  apiPageQuery,
  apiStatementLinesSchema,
  apiStatementSchema,
  apiStatementsSchema,
  dueText,
  idParam,
  OWN_DUE_LABELS,
  OWN_PAYOUT_LABELS,
  type OwnPayout,
} from "@dahab/shared";
import type { Db } from "../../db/client.ts";
import type { App } from "../../http/module.ts";
import type { Member } from "../../lib/member.ts";
import type { OwnMoneyService } from "../merchant-money/own-money.service.ts";
import { type ApiGuard, keyOf } from "./api-guard.ts";
import { referencesOf } from "./references.ts";

const toStatement = (one: OwnPayout): ApiStatement => ({
  ...{ id: one.id, status: one.status, amount: one.amount, reason: one.reason },
  status_text: OWN_PAYOUT_LABELS[one.status],
  lines: one.lineCount,
  collected: one.cash,
  fees: one.fee,
  created_at: one.at,
  paid_at: one.paidAt,
});

export function statementRoutes(v1: App, liveOnly: ApiGuard, db: Db, money: OwnMoneyService): void {
  const reads = liveOnly("money.use");
  v1.get(
    "/balance",
    { onRequest: reads, schema: { response: { 200: apiBalanceSchema } } },
    async (request) => {
      const now = await money.get(keyOf(request).member);
      return {
        ...{ available: now.available, total: now.due, owed: now.owes, expected: now.expected },
        waiting_for_cash: now.waiting,
        on_hold: now.held,
        in_statements: now.reserved,
      };
    },
  );
  v1.get(
    "/statements",
    {
      onRequest: reads,
      schema: { querystring: apiPageQuery, response: { 200: apiStatementsSchema } },
    },
    async (request) => {
      const { items, nextCursor } = await money.payouts(keyOf(request).member, request.query);
      return { items: items.map(toStatement), next: nextCursor };
    },
  );
  v1.get(
    "/statements/:id",
    { onRequest: reads, schema: { params: idParam, response: { 200: apiStatementSchema } } },
    async (request) => toStatement(await money.payout(keyOf(request).member, request.params.id)),
  );
  v1.get(
    "/statements/:id/lines",
    {
      onRequest: reads,
      schema: {
        params: idParam,
        querystring: apiPageQuery,
        response: { 200: apiStatementLinesSchema },
      },
    },
    async (request) => linesOf(keyOf(request).member, request.params.id, request.query.cursor),
  );

  async function linesOf(
    member: Member,
    id: number,
    cursor: number | undefined,
  ): Promise<ApiStatementLines> {
    // كشف غيره غير موجود، لا كشف فارغ
    const { id: payoutId } = await money.payout(member, id);
    const { items, nextCursor } = await money.dues(member, { payoutId, cursor });
    const numbers = items.map(({ number }) => number);
    const references = await db.asMember(member, (tx) => referencesOf(tx, numbers));
    return {
      items: items.map(({ id: line, merchantId, at, kind, note, number, cash, fee, amount }) => ({
        ...{ id: line, at, kind, number, fee, amount },
        kind_text: dueText({ kind, note }, OWN_DUE_LABELS),
        merchant_id: merchantId,
        reference: references.get(number) ?? null,
        collected: cash,
      })),
      next: nextCursor,
    };
  }
}
