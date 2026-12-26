/** زبون يطلب مبلغاً آخر، ونظام التاجر يجيب. لا يعمل إلا لمفتاح فتح له صاحب الحساب ذلك، وضمن حده */
import {
  type ApiApprovals,
  apiAnswerBody,
  apiApprovalsSchema,
  apiShipmentSchema,
  idParam,
} from "@dahab/shared";
import type { Db } from "../../db/client.ts";
import { metaOf } from "../../http/guards.ts";
import type { App } from "../../http/module.ts";
import type { Member } from "../../lib/member.ts";
import type { OwnAmountsService } from "../amounts/own-amounts.service.ts";
import { type ApiGuard, keyOf } from "./api-guard.ts";
import type { LiveShipments } from "./live-shipments.ts";
import { referencesOf } from "./references.ts";

interface Needs {
  db: Db;
  amounts: OwnAmountsService;
  live: LiveShipments;
}
export function approvalRoutes(v1: App, liveOnly: ApiGuard, { db, amounts, live }: Needs): void {
  const answers = liveOnly("amount.approve");
  v1.get(
    "/approvals",
    { onRequest: answers, schema: { response: { 200: apiApprovalsSchema } } },
    async (request) => waiting(keyOf(request).member),
  );
  /** يعود بالشحنة كما صارت بعد الجواب */
  v1.post(
    "/approvals/:id",
    {
      onRequest: answers,
      schema: { params: idParam, body: apiAnswerBody, response: { 200: apiShipmentSchema } },
    },
    async (request) => {
      const { member } = keyOf(request);
      const { params, body } = request;
      const number = await amounts.answer(member, params.id, body.answer, metaOf(request));
      return live.get(member, number);
    },
  );

  async function waiting(member: Member): Promise<ApiApprovals> {
    const asks = await amounts.waiting(member);
    const numbers = asks.map(({ number }) => number);
    const references = await db.asMember(member, (tx) => referencesOf(tx, numbers));
    return {
      items: asks.map((ask) => ({
        ...{ id: ask.id, number: ask.number, kind: ask.kind, text: ask.text },
        reference: references.get(ask.number) ?? null,
        cod_amount: ask.before,
        new_amount: ask.after,
        asked_at: ask.askedAt,
        answer_by: ask.dueAt,
        over_limit: ask.overLimit !== null,
      })),
    };
  }
}
