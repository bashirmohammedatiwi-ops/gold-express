/** مبلغ الشحنة بعد استلامها: يطلب تغييره المندوب أو المتابعة، ويوافق عليه التاجر */
import {
  amountCodeBody,
  amountRequestBody,
  approvalCodeSchema,
  idParam,
  merchantRulesBody,
  merchantRulesSchema,
  numberParam,
  ownAmountAnswerBody,
  ownAmountAskSchema,
  ownAmountBody,
  ownerCodeSchema,
  ownShipmentSchema,
  shipmentAmountsSchema,
  takeBackBody,
  takeBackOfferSchema,
  takenBackSchema,
} from "@dahab/shared";
import { and, lt, sql } from "drizzle-orm";
import { z } from "zod";
import type { Db, Tx } from "../../db/client.ts";
import { amountRequests } from "../../db/schema/index.ts";
import { actorOf, allow, metaOf } from "../../http/guards.ts";
import { allowMember, memberOf } from "../../http/member-guard.ts";
import { type App, done, type Module, type ModuleContext, ok } from "../../http/module.ts";
import type { ShipmentHappening } from "../../lib/events.ts";
import type { Member } from "../../lib/member.ts";
import { trackingBase } from "../../lib/tracking-link.ts";
import { ChangeWriter } from "../changes/change-writer.ts";
import { viewOwnShipment } from "../merchant-shipments/own-shipment-view.ts";
import { phoneCodesFor } from "../merchant-team/phone-codes.ts";
import { OperationsService } from "../shipments/operations.service.ts";
import { endAmount, IS_WAITING_AMOUNT, waitingAmountOf } from "./amount-file.ts";
import { AmountRequestsService } from "./amount-requests.service.ts";
import { AmountWriter } from "./amount-writer.ts";
import { MerchantRulesService } from "./merchant-rules.service.ts";
import { GIVES_APPROVAL_CODE, issueApprovalCode } from "./offline-approval.ts";
import { OwnAmountsService } from "./own-amounts.service.ts";
import { takeBack, takeBackOffer } from "./take-back.ts";

const MINUTE = 60_000;

export const amountsModule: Module = {
  name: "amounts",
  register(app, { db, config, events, background }) {
    const operations = new OperationsService(db, events);
    const writer = new AmountWriter(new ChangeWriter(events, operations));
    takeBackRoutes(app, db, operations);
    staffRoutes(app, new AmountRequestsService(db, writer, phoneCodesFor(app, db, config)));
    offlineRoutes(app, db, config.SECRETS_KEYS[0]);
    ownRoutes(app, { db, config }, new OwnAmountsService(db, writer));
    rulesRoutes(app, new MerchantRulesService(db));
    events.onShipment(dropWithShipment);
    background.add({ name: "amount_deadlines", everyMs: MINUTE, run: () => expireAmounts(db) });
  },
};

function staffRoutes(app: App, amounts: AmountRequestsService): void {
  app.get(
    "/api/shipments/:number/amounts",
    {
      onRequest: allow("shipments.read"),
      schema: { params: numberParam, response: { 200: shipmentAmountsSchema } },
    },
    async (request) => amounts.ofShipment(actorOf(request), request.params.number),
  );
  app.post(
    "/api/shipments/:number/amounts",
    {
      onRequest: allow("shipments.carry", "shipments.follow_up"),
      schema: { params: numberParam, body: amountRequestBody, response: { 200: ok } },
    },
    async (request) => {
      await amounts.ask(actorOf(request), request.params.number, request.body);
      return done;
    },
  );
  app.post(
    "/api/shipments/:number/amounts/whole",
    {
      onRequest: allow("shipments.carry", "shipments.follow_up"),
      schema: { params: numberParam, response: { 200: ok } },
    },
    async (request) => {
      await amounts.takeWhole(actorOf(request), request.params.number);
      return done;
    },
  );
  app.post(
    "/api/amounts/:id/code",
    {
      onRequest: allow("shipments.follow_up"),
      schema: { params: idParam, response: { 200: ownerCodeSchema } },
    },
    async (request) => amounts.sendCode(actorOf(request), request.params.id, metaOf(request)),
  );
  app.post(
    "/api/amounts/:id/confirm",
    {
      onRequest: allow("shipments.follow_up"),
      schema: { params: idParam, body: amountCodeBody, response: { 200: ok } },
    },
    async (request) => {
      await amounts.confirm(actorOf(request), request.params.id, request.body.code);
      return done;
    },
  );
}

function takeBackRoutes(app: App, db: Db, operations: OperationsService): void {
  const onRequest = allow("shipments.resolve");
  app.get(
    "/api/shipments/:number/take-back",
    { onRequest, schema: { params: numberParam, response: { 200: takeBackOfferSchema } } },
    async (request) => takeBackOffer(db, actorOf(request), request.params.number),
  );
  app.post(
    "/api/shipments/:number/take-back",
    {
      onRequest,
      schema: { params: numberParam, body: takeBackBody, response: { 200: takenBackSchema } },
    },
    async (request) =>
      takeBack(
        db,
        operations,
        actorOf(request),
        request.params.number,
        request.body,
        metaOf(request),
      ),
  );
}

function offlineRoutes(app: App, db: Db, secret: Buffer): void {
  app.post(
    "/api/shipments/:number/amounts/approval-code",
    {
      onRequest: allow(...GIVES_APPROVAL_CODE),
      schema: { params: numberParam, response: { 200: approvalCodeSchema } },
    },
    async (request) => {
      const actor = actorOf(request);
      const { number } = request.params;
      return db.asActor(actor, (tx) => issueApprovalCode(tx, actor, number, secret));
    },
  );
}

/** كل جواب هو الشحنة كما صارت */
function ownRoutes(
  app: App,
  { db, config }: Pick<ModuleContext, "db" | "config">,
  amounts: OwnAmountsService,
): void {
  const now = (member: Member, number: string) =>
    db.asMember(member, (tx) => viewOwnShipment(tx, member, number, trackingBase(config)));
  app.get(
    "/api/merchant-app/amounts",
    {
      onRequest: allowMember("amount.approve"),
      schema: { response: { 200: z.array(ownAmountAskSchema) } },
    },
    async (request) => amounts.waiting(memberOf(request)),
  );
  app.post(
    "/api/merchant-app/amounts/:id/answer",
    {
      onRequest: allowMember("amount.approve"),
      schema: { params: idParam, body: ownAmountAnswerBody, response: { 200: ownShipmentSchema } },
    },
    async (request) => {
      const member = memberOf(request);
      const { params, body } = request;
      return now(member, await amounts.answer(member, params.id, body.answer, metaOf(request)));
    },
  );
  app.post(
    "/api/merchant-app/shipments/:number/amount",
    {
      onRequest: allowMember("shipments.read"),
      schema: { params: numberParam, body: ownAmountBody, response: { 200: ownShipmentSchema } },
    },
    async (request) => {
      const member = memberOf(request);
      const { number } = request.params;
      await amounts.ask(member, number, request.body, metaOf(request));
      return now(member, number);
    },
  );
}

function rulesRoutes(app: App, rules: MerchantRulesService): void {
  const onRequest = allowMember("account.own");
  app.get(
    "/api/merchant-app/rules",
    { onRequest, schema: { response: { 200: merchantRulesSchema } } },
    async (request) => rules.get(memberOf(request)),
  );
  app.put(
    "/api/merchant-app/rules",
    { onRequest, schema: { body: merchantRulesBody, response: { 200: merchantRulesSchema } } },
    async (request) => rules.save(memberOf(request), request.body, metaOf(request)),
  );
}

const ENDS: readonly ShipmentHappening["type"][] = [
  "deliver",
  "force_deliver",
  "cancel",
  "confirm_return",
  "return_to_merchant",
  "declare_lost",
];
/** سُلّمت بمبلغها القديم، أو لم يبق ما يُدفع */
async function dropWithShipment(tx: Tx, { type, after }: ShipmentHappening): Promise<void> {
  if (!ENDS.includes(type)) return;
  const waiting = await waitingAmountOf(tx, after.id);
  if (waiting) await endAmount(tx, waiting.id, { status: "dropped" });
}

/** لم يرد أحد، فلا يتغير شيء. المتابعة عندها مهمتها منذ دقائق */
const expireAmounts = (db: Db): Promise<void> =>
  db.asSystem(async (tx) => {
    const isLate = and(IS_WAITING_AMOUNT, lt(amountRequests.dueAt, sql`now()`));
    await tx.update(amountRequests).set({ status: "expired" }).where(isLate);
  });
