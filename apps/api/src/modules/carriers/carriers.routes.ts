/** شركات التوصيل: الإدارة تتفق وتحاسب، والفرع يسلّم ويستلم، والمتابعة تسأل */
import {
  carrierCreateBody,
  carrierFileSchema,
  carrierLinesQuery,
  carrierLinesSchema,
  carrierListSchema,
  carrierLossBody,
  carrierPricesBody,
  carrierSettleBody,
  carrierSettlementSchema,
  carrierSettlementsSchema,
  carrierStatusesBody,
  carrierStatusesSchema,
  carrierUpdateBody,
  carrierVerdictBody,
  idParam,
} from "@dahab/shared";
import { z } from "zod";
import { actorOf, allow, metaOf } from "../../http/guards.ts";
import { type App, created, done, type Module, ok } from "../../http/module.ts";
import { MerchantsService } from "../merchants/merchants.service.ts";
import { OperationsService } from "../shipments/operations.service.ts";
import { CarrierAccountService } from "./carrier-account.service.ts";
import { countCarrierDays } from "./carrier-days.ts";
import { NewsReader } from "./carrier-news.ts";
import { CarrierParcelsService } from "./carrier-parcels.service.ts";
import { SEES, SEES_ACCOUNT } from "./carrier-rights.ts";
import { CarrierStatusesService } from "./carrier-statuses.ts";
import { workRoutes } from "./carrier-work.routes.ts";
import { CarrierWorkService } from "./carrier-work.service.ts";
import { carrierExports } from "./carriers.exports.ts";
import { CarriersService } from "./carriers.service.ts";
import { CarrierLink } from "./link/carrier-link.ts";
import { checkCarriersNightly } from "./link/night-check.ts";
import { theirLinkRoutes } from "./link/their-link.routes.ts";
import { TheirLink } from "./link/their-link.ts";
import { reconciliationExports } from "./reconciliation/reconciliation.exports.ts";
import { reconciliationRoutes } from "./reconciliation/reconciliation.routes.ts";
import { Reconciliations } from "./reconciliation/reconciliation.service.ts";

const MINUTE = 60_000;
export const carriersModule: Module = {
  name: "carriers",
  optional: {
    label: "شركات التوصيل",
    about: "تسليم شحنات إلى شركات أخرى واستلام شحناتها، وحساب بالصافي مع كل شركة",
    before: "اتفق مع الشركة على أسعارها وحد دينها، واسأل المحامي عن مشاركة بيانات الزبائن معها",
  },
  register(app, { db, config, events, background, exporter }) {
    const operations = new OperationsService(db, events);
    const news = new NewsReader(operations);
    const statuses = new CarrierStatusesService(db, news);
    const link = new CarrierLink(db, config, news);
    const services = {
      statuses,
      carriers: new CarriersService(db, config, new MerchantsService(db)),
      work: new CarrierWorkService(db, operations),
      parcels: new CarrierParcelsService(db, news),
      account: new CarrierAccountService(db),
    };
    theirLinkRoutes(app, db, new TheirLink(db, news));
    background.add({ name: "carrier_send", everyMs: MINUTE, run: () => link.send() });
    background.add({
      ...{ name: "carrier_news", everyMs: MINUTE },
      run: async () => {
        await link.readNews();
        await statuses.replayKnown();
      },
    });
    background.add({ name: "carrier_ask", everyMs: 15 * MINUTE, run: () => link.askSilent() });
    background.add({
      ...{ name: "carrier_night", everyMs: 60 * MINUTE },
      run: () => checkCarriersNightly(db, link),
    });
    background.add({
      ...{ name: "carrier_days", everyMs: 60 * MINUTE },
      run: () => countCarrierDays(db),
    });
    agreementRoutes(app, services);
    workRoutes(app, services);
    accountRoutes(app, services);
    carrierExports(app, exporter, services);
    const reconciliations = new Reconciliations(db, link);
    reconciliationRoutes(app, reconciliations);
    reconciliationExports(app, exporter, reconciliations);
  },
};

export interface CarrierServices {
  carriers: CarriersService;
  statuses: CarrierStatusesService;
  work: CarrierWorkService;
  parcels: CarrierParcelsService;
  account: CarrierAccountService;
}

function agreementRoutes(app: App, { carriers, statuses }: CarrierServices): void {
  const sees = allow(...SEES);
  const manages = allow("partners.write");
  const file = { params: idParam, response: { 200: carrierFileSchema } };
  app.get(
    "/api/carriers",
    { onRequest: sees, schema: { response: { 200: carrierListSchema } } },
    async (request) => carriers.list(actorOf(request)),
  );
  app.post(
    "/api/carriers",
    { onRequest: manages, schema: { body: carrierCreateBody, response: { 201: created } } },
    async (request, reply) =>
      reply
        .status(201)
        .send(await carriers.create(actorOf(request), request.body, metaOf(request))),
  );
  app.get("/api/carriers/:id", { onRequest: sees, schema: file }, async (request) =>
    carriers.file(actorOf(request), request.params.id),
  );
  app.patch(
    "/api/carriers/:id",
    { onRequest: manages, schema: { ...file, body: carrierUpdateBody } },
    async (request) =>
      carriers.update(actorOf(request), request.params.id, request.body, metaOf(request)),
  );
  app.put(
    "/api/carriers/:id/prices",
    { onRequest: manages, schema: { ...file, body: carrierPricesBody } },
    async (request) =>
      carriers.setPrices(actorOf(request), request.params.id, request.body, metaOf(request)),
  );
  app.post("/api/carriers/:id/start", { onRequest: manages, schema: file }, async (request) =>
    carriers.start(actorOf(request), request.params.id, metaOf(request)),
  );
  app.post("/api/carriers/:id/stop", { onRequest: manages, schema: file }, async (request) =>
    carriers.stop(actorOf(request), request.params.id, metaOf(request)),
  );
  app.get(
    "/api/carriers/:id/statuses",
    {
      onRequest: allow("partners.write", "shipments.follow_up"),
      schema: { params: idParam, response: { 200: carrierStatusesSchema } },
    },
    async (request) => statuses.get(actorOf(request), request.params.id),
  );
  app.put(
    "/api/carriers/:id/statuses",
    {
      onRequest: manages,
      schema: {
        params: idParam,
        body: carrierStatusesBody,
        response: { 200: z.object({ applied: z.number().int() }) },
      },
    },
    async (request) =>
      statuses.save(actorOf(request), request.params.id, request.body, metaOf(request)),
  );
  app.post(
    "/api/carrier-updates/:id/seen",
    {
      onRequest: allow("shipments.follow_up"),
      schema: { params: idParam, response: { 200: ok } },
    },
    async (request) => {
      await statuses.see(actorOf(request), request.params.id);
      return done;
    },
  );
}

function accountRoutes(app: App, { account }: CarrierServices): void {
  const sees = allow(...SEES_ACCOUNT);
  app.get(
    "/api/carriers/:id/lines",
    {
      onRequest: sees,
      schema: {
        params: idParam,
        querystring: carrierLinesQuery,
        response: { 200: carrierLinesSchema },
      },
    },
    async (request) => account.lines(actorOf(request), request.params.id, request.query),
  );
  app.get(
    "/api/carriers/:id/settlements",
    {
      onRequest: sees,
      schema: { params: idParam, response: { 200: carrierSettlementsSchema } },
    },
    async (request) => account.settlements(actorOf(request), request.params.id),
  );
  app.post(
    "/api/carrier-lines/:id/decide",
    {
      onRequest: allow("differences.decide"),
      schema: { params: idParam, body: carrierVerdictBody, response: { 200: ok } },
    },
    async (request) => {
      await account.decide(actorOf(request), request.params.id, request.body, metaOf(request));
      return done;
    },
  );
  app.post(
    "/api/carriers/:id/losses",
    {
      onRequest: allow("compensations.approve"),
      schema: { params: idParam, body: carrierLossBody, response: { 200: ok } },
    },
    async (request) => {
      await account.chargeLoss(actorOf(request), request.params.id, request.body, metaOf(request));
      return done;
    },
  );
  app.post(
    "/api/carriers/:id/settle",
    {
      onRequest: allow("cash.receive"),
      schema: {
        params: idParam,
        body: carrierSettleBody,
        response: { 200: carrierSettlementSchema },
      },
    },
    async (request) =>
      account.settle(actorOf(request), request.params.id, request.body, metaOf(request)),
  );
}
