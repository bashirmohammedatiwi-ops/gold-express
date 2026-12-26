/** مال التاجر في تطبيقه */
import {
  idParam,
  ownDueListQuery,
  ownDueListSchema,
  ownMoneySchema,
  ownPayoutBody,
  ownPayoutListQuery,
  ownPayoutListSchema,
  ownPayoutSchema,
  payoutDestinationBody,
  payoutDestinationSchema,
  payoutOfferQuery,
  payoutOfferSchema,
} from "@dahab/shared";
import { metaOf } from "../../http/guards.ts";
import { allowMember, memberOf } from "../../http/member-guard.ts";
import type { App, Module } from "../../http/module.ts";
import { phoneCodesFor } from "../merchant-team/phone-codes.ts";
import { expireUnconfirmed } from "../payouts/expiry.ts";
import { DestinationService } from "./destination.service.ts";
import { ownMoneyExports } from "./merchant-money.exports.ts";
import { OwnMoneyService } from "./own-money.service.ts";
import { pauseRequestsOf } from "./pauses.ts";

const MINUTE = 60_000;
const BASE = "/api/merchant-app";

export const merchantMoneyModule: Module = {
  name: "merchant-money",
  register(app, { db, config, events, background, memberExporter }) {
    const money = new OwnMoneyService(db);
    readRoutes(app, money);
    askRoutes(app, money);
    destinationRoute(app, new DestinationService(db, phoneCodesFor(app, db, config)));
    ownMoneyExports(app, memberExporter, money);
    events.onMember(pauseRequestsOf);
    background.add({
      name: "payout_confirmations",
      everyMs: MINUTE,
      run: () => expireUnconfirmed(db),
    });
  },
};

const onRequest = allowMember("money.use");

function readRoutes(app: App, money: OwnMoneyService): void {
  app.get(
    `${BASE}/money`,
    { onRequest, schema: { response: { 200: ownMoneySchema } } },
    async (request) => money.get(memberOf(request)),
  );
  app.get(
    `${BASE}/dues`,
    { onRequest, schema: { querystring: ownDueListQuery, response: { 200: ownDueListSchema } } },
    async (request) => money.dues(memberOf(request), request.query),
  );
  app.get(
    `${BASE}/payouts`,
    {
      onRequest,
      schema: { querystring: ownPayoutListQuery, response: { 200: ownPayoutListSchema } },
    },
    async (request) => money.payouts(memberOf(request), request.query),
  );
  app.get(
    `${BASE}/payouts/:id`,
    { onRequest, schema: { params: idParam, response: { 200: ownPayoutSchema } } },
    async (request) => money.payout(memberOf(request), request.params.id),
  );
  app.get(
    `${BASE}/payout-offer`,
    { onRequest, schema: { querystring: payoutOfferQuery, response: { 200: payoutOfferSchema } } },
    async (request) => money.offer(memberOf(request), request.query.amount),
  );
}

function askRoutes(app: App, money: OwnMoneyService): void {
  app.post(
    `${BASE}/payouts`,
    { onRequest, schema: { body: ownPayoutBody, response: { 200: ownPayoutSchema } } },
    async (request) => money.ask(memberOf(request), request.body, metaOf(request)),
  );
  app.post(
    `${BASE}/payouts/:id/cancel`,
    { onRequest, schema: { params: idParam, response: { 200: ownPayoutSchema } } },
    async (request) => money.cancel(memberOf(request), request.params.id, metaOf(request)),
  );
  app.post(
    `${BASE}/payouts/:id/confirm`,
    {
      onRequest: allowMember("account.own"),
      schema: { params: idParam, response: { 200: ownPayoutSchema } },
    },
    async (request) => money.confirm(memberOf(request), request.params.id, metaOf(request)),
  );
}

const destinationRoute = (app: App, destination: DestinationService) =>
  app.put(
    `${BASE}/payout-destination`,
    {
      onRequest: allowMember("account.own"),
      schema: { body: payoutDestinationBody, response: { 200: payoutDestinationSchema } },
    },
    async (request) => destination.set(memberOf(request), request.body, metaOf(request)),
  );
