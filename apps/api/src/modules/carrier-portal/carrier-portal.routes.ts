/** بوابة شركة التوصيل: شحناتها وحسابها ومطابقتها ومن يدخلها، وما تفعله الإدارة بمستخدميها */
import {
  carrierLinesQuery,
  carrierLinesSchema,
  carrierUserBody,
  carrierUserPassSchema,
  carrierUsersSchema,
  idParam,
  numberParam,
  PHOTO_LIMITS,
  portalAccountSchema,
  portalAnswerBody,
  portalHomeSchema,
  portalParcelFileSchema,
  portalParcelsQuery,
  portalParcelsSchema,
  portalReceiveBody,
  portalReceivedSchema,
  portalSaidSchema,
  portalSayBody,
  portalSendBackBody,
  portalSentBackSchema,
  portalSettlementsSchema,
  reconcileFileQuery,
  reconcileReceivedSchema,
  reconcileRowSchema,
  reconcileRowsQuery,
  reconcileRowsSchema,
  reconciliationFileSchema,
  reconciliationsQuery,
  reconciliationsSchema,
  STATEMENT_LIMITS,
  uuidParam,
} from "@dahab/shared";
import type { Db } from "../../db/client.ts";
import { allowCarrier, carrierSignedIn, carrierUserOf } from "../../http/carrier-guard.ts";
import { actorOf, allow, metaOf } from "../../http/guards.ts";
import { type App, done, type Module, ok } from "../../http/module.ts";
import { invalidField } from "../../lib/errors.ts";
import { NewsReader } from "../carriers/carrier-news.ts";
import { FILES_OFTEN, fileIn } from "../carriers/reconciliation/reconciliation.routes.ts";
import { phoneCodesFor } from "../merchant-team/phone-codes.ts";
import { OperationsService } from "../shipments/operations.service.ts";
import { CarrierLogin } from "./carrier-login.ts";
import { carrierPortalExports } from "./carrier-portal.exports.ts";
import { type By, CarrierUsers, stopIdleCarrierUsers } from "./carrier-users.ts";
import { carrierLoginRoutes } from "./login.routes.ts";
import { PortalAccounts } from "./portal-account.ts";
import { parcelFile, parcelsOf } from "./portal-parcels.ts";
import { PortalWork } from "./portal-work.ts";

const HOUR = 3_600_000;

/** ليس قسماً اختيارياً بمفتاحه: يعمل ما دام قسم الشركات يعمل، والجلسة تفحص ذلك */
export const carrierPortalModule: Module = {
  name: "carrier-portal",
  register(app, { db, config, events, photos, background, carrierExporter }) {
    const codes = phoneCodesFor(app, db, config);
    const users = new CarrierUsers(db, codes, config.CARRIERS_ORIGIN ?? null);
    const accounts = new PortalAccounts(db);
    const news = new NewsReader(new OperationsService(db, events));
    carrierLoginRoutes(app, new CarrierLogin(db, codes), config);
    parcelRoutes(app, db, new PortalWork(db, news, photos));
    accountRoutes(app, accounts);
    userRoutes(app, users);
    officeRoutes(app, users);
    carrierPortalExports(app, carrierExporter, db, accounts);
    background.add({
      ...{ name: "idle_carrier_users", everyMs: HOUR },
      run: () => stopIdleCarrierUsers(db),
    });
  },
};

function parcelRoutes(app: App, db: Db, work: PortalWork): void {
  const onRequest = carrierSignedIn;
  const file = { params: numberParam, response: { 200: portalParcelFileSchema } };
  app.get(
    "/api/carrier-app/parcels",
    {
      onRequest,
      schema: { querystring: portalParcelsQuery, response: { 200: portalParcelsSchema } },
    },
    async (request) => {
      const user = carrierUserOf(request);
      return db.asCarrier(user, (tx) => parcelsOf(tx, user, request.query));
    },
  );
  app.get("/api/carrier-app/parcels/:number", { onRequest, schema: file }, async (request) => {
    const user = carrierUserOf(request);
    return db.asCarrier(user, (tx) => parcelFile(tx, user, request.params.number));
  });
  app.post(
    "/api/carrier-app/parcels/receive",
    { onRequest, schema: { body: portalReceiveBody, response: { 200: portalReceivedSchema } } },
    async (request) => work.receive(carrierUserOf(request), request.body.numbers, metaOf(request)),
  );
  app.post(
    "/api/carrier-app/parcels/send-back",
    { onRequest, schema: { body: portalSendBackBody, response: { 200: portalSentBackSchema } } },
    async (request) => work.sendBack(carrierUserOf(request), request.body.numbers, metaOf(request)),
  );
  app.post(
    "/api/carrier-app/parcels/:number/say",
    {
      onRequest,
      schema: { params: numberParam, body: portalSayBody, response: { 200: portalSaidSchema } },
    },
    async (request) =>
      work.say(carrierUserOf(request), request.params.number, request.body, metaOf(request)),
  );
  app.post(
    "/api/carrier-app/parcels/:number/photos",
    {
      ...{ onRequest, bodyLimit: PHOTO_LIMITS.bytes, schema: file },
      config: { rateLimit: { max: 120, timeWindow: "1 minute" } },
    },
    async (request) => {
      if (!Buffer.isBuffer(request.body)) throw invalidField("photo", "أرسل صورة");
      return work.addPhoto(
        carrierUserOf(request),
        request.params.number,
        request.body,
        metaOf(request),
      );
    },
  );
}

function accountRoutes(app: App, accounts: PortalAccounts): void {
  const onRequest = allowCarrier("manager");
  app.get(
    "/api/carrier-app/home",
    { onRequest: carrierSignedIn, schema: { response: { 200: portalHomeSchema } } },
    async (request) => accounts.home(carrierUserOf(request)),
  );
  app.get(
    "/api/carrier-app/account",
    { onRequest, schema: { response: { 200: portalAccountSchema } } },
    async (request) => accounts.account(carrierUserOf(request)),
  );
  app.get(
    "/api/carrier-app/lines",
    {
      onRequest,
      schema: { querystring: carrierLinesQuery, response: { 200: carrierLinesSchema } },
    },
    async (request) => accounts.lines(carrierUserOf(request), request.query),
  );
  app.get(
    "/api/carrier-app/settlements",
    { onRequest, schema: { response: { 200: portalSettlementsSchema } } },
    async (request) => accounts.settlements(carrierUserOf(request)),
  );
  app.get(
    "/api/carrier-app/reconciliations",
    {
      onRequest,
      schema: { querystring: reconciliationsQuery, response: { 200: reconciliationsSchema } },
    },
    async (request) => accounts.reconciliations(carrierUserOf(request), request.query.cursor),
  );
  app.post(
    "/api/carrier-app/reconciliations",
    {
      ...{ onRequest, bodyLimit: STATEMENT_LIMITS.bytes, config: FILES_OFTEN },
      schema: { querystring: reconcileFileQuery, response: { 200: reconcileReceivedSchema } },
    },
    async (request) =>
      accounts.receiveFile(
        carrierUserOf(request),
        { file: fileIn(request), query: request.query },
        metaOf(request),
      ),
  );
  app.get(
    "/api/carrier-app/reconciliations/:id",
    { onRequest, schema: { params: idParam, response: { 200: reconciliationFileSchema } } },
    async (request) => accounts.reconciliation(carrierUserOf(request), request.params.id),
  );
  app.get(
    "/api/carrier-app/reconciliations/:id/rows",
    {
      onRequest,
      schema: {
        ...{ params: idParam, querystring: reconcileRowsQuery },
        response: { 200: reconcileRowsSchema },
      },
    },
    async (request) => accounts.rows(carrierUserOf(request), request.params.id, request.query),
  );
  app.post(
    "/api/carrier-app/reconciliation-rows/:id/answer",
    {
      onRequest,
      schema: { params: idParam, body: portalAnswerBody, response: { 200: reconcileRowSchema } },
    },
    async (request) =>
      accounts.answer(carrierUserOf(request), request.params.id, request.body, metaOf(request)),
  );
}

/** مدير الشركة ومن يعمل معه */
function userRoutes(app: App, users: CarrierUsers): void {
  const onRequest = allowCarrier("manager");
  app.get(
    "/api/carrier-app/users",
    { onRequest, schema: { response: { 200: carrierUsersSchema } } },
    async (request) => users.list(carrierUserOf(request)),
  );
  app.post(
    "/api/carrier-app/users",
    { onRequest, schema: { body: carrierUserBody, response: { 200: carrierUserPassSchema } } },
    async (request) => users.add(carrierUserOf(request), request.body, metaOf(request)),
  );
  app.post(
    "/api/carrier-app/users/:id/again",
    { onRequest, schema: { params: uuidParam, response: { 200: carrierUserPassSchema } } },
    async (request) => users.again(carrierUserOf(request), request.params.id, metaOf(request)),
  );
  app.post(
    "/api/carrier-app/users/:id/stop",
    { onRequest, schema: { params: uuidParam, response: { 200: ok } } },
    async (request) => {
      await users.stop(carrierUserOf(request), request.params.id, metaOf(request));
      return done;
    },
  );
}

/** والإدارة: تدعو أول مدير، وتعيد من ضاعت كلمته، وتوقف من تطلب الشركة إيقافه */
function officeRoutes(app: App, users: CarrierUsers): void {
  const onRequest = allow("partners.write");
  const oneUser = uuidParam.extend({ carrierId: idParam.shape.id });
  app.get(
    "/api/carriers/:id/users",
    { onRequest, schema: { params: idParam, response: { 200: carrierUsersSchema } } },
    async (request) => users.list({ actor: actorOf(request), carrierId: request.params.id }),
  );
  app.post(
    "/api/carriers/:id/users",
    {
      onRequest,
      schema: { params: idParam, body: carrierUserBody, response: { 200: carrierUserPassSchema } },
    },
    async (request) =>
      users.add(
        { actor: actorOf(request), carrierId: request.params.id },
        request.body,
        metaOf(request),
      ),
  );
  app.post(
    "/api/carriers/:carrierId/users/:id/again",
    { onRequest, schema: { params: oneUser, response: { 200: carrierUserPassSchema } } },
    async (request) => {
      const by: By = { actor: actorOf(request), carrierId: request.params.carrierId };
      return users.again(by, request.params.id, metaOf(request));
    },
  );
  app.post(
    "/api/carriers/:carrierId/users/:id/stop",
    { onRequest, schema: { params: oneUser, response: { 200: ok } } },
    async (request) => {
      const by: By = { actor: actorOf(request), carrierId: request.params.carrierId };
      await users.stop(by, request.params.id, metaOf(request));
      return done;
    },
  );
}
