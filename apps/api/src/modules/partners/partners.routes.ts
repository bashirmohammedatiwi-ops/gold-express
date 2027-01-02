/** الشركاء: الإدارة تتفق معهم، وصاحب الحساب يجيب من يطلب العمل باسمه */
import {
  commissionBody,
  commissionEndBody,
  commissionParams,
  decisionBody,
  idParam,
  merchantPartnerSchema,
  partnerAnswerBody,
  partnerBody,
  partnerCommissionsSchema,
  partnerLinksQuery,
  partnerLinksSchema,
  payDirectlyBody,
  waitingCommissionsSchema,
} from "@dahab/shared";
import { actorOf, allow, metaOf } from "../../http/guards.ts";
import { allowMember, memberOf } from "../../http/member-guard.ts";
import { done, type Module, ok } from "../../http/module.ts";
import { codesByMessage } from "../../lib/messages.ts";
import { phoneCodesFor } from "../merchant-team/phone-codes.ts";
import { CommissionsService } from "./commissions.service.ts";
import { PartnerAsks } from "./partner-asks.ts";
import { partnerPortalRoutes } from "./partner-portal.routes.ts";
import { commissionExports, partnerExports } from "./partners.exports.ts";
import { PartnersService } from "./partners.service.ts";

export const partnersModule: Module = {
  name: "partners",
  register(app, context) {
    const { db, config, exporter } = context;
    const partners = new PartnersService(db, codesByMessage(config));
    partnerExports(app, exporter, partners);
    const manages = allow("partners.write");
    app.get(
      "/api/merchants/:id/partner",
      {
        onRequest: allow("merchants.read"),
        schema: { params: idParam, response: { 200: merchantPartnerSchema } },
      },
      async (request) => ({ partner: await partners.get(actorOf(request), request.params.id) }),
    );
    app.put(
      "/api/merchants/:id/partner",
      {
        onRequest: manages,
        schema: { params: idParam, body: partnerBody, response: { 200: merchantPartnerSchema } },
      },
      async (request) => {
        const { params, body } = request;
        return { partner: await partners.save(actorOf(request), params.id, body, metaOf(request)) };
      },
    );
    app.get(
      "/api/merchants/:id/partner/merchants",
      {
        onRequest: allow("merchants.read"),
        schema: {
          params: idParam,
          querystring: partnerLinksQuery,
          response: { 200: partnerLinksSchema },
        },
      },
      async (request) => partners.links(actorOf(request), request.params.id, request.query),
    );
    app.post(
      "/api/merchants/:id/pay-directly",
      {
        onRequest: manages,
        schema: { params: idParam, body: payDirectlyBody, response: { 200: ok } },
      },
      async (request) => {
        const { params, body } = request;
        await partners.payDirectly(actorOf(request), params.id, body.note, metaOf(request));
        return done;
      },
    );

    const commissions = new CommissionsService(db);
    commissionExports(app, exporter, commissions);
    app.get(
      "/api/partner-commissions/waiting",
      { onRequest: manages, schema: { response: { 200: waitingCommissionsSchema } } },
      async (request) => commissions.waiting(actorOf(request)),
    );
    app.get(
      "/api/merchants/:id/partner/commissions",
      {
        onRequest: allow("merchants.read"),
        schema: { params: idParam, response: { 200: partnerCommissionsSchema } },
      },
      async (request) => commissions.list(actorOf(request), request.params.id),
    );
    app.post(
      "/api/merchants/:id/partner/commissions",
      {
        onRequest: manages,
        schema: { params: idParam, body: commissionBody, response: { 200: ok } },
      },
      async (request) => {
        const { params, body } = request;
        await commissions.propose(actorOf(request), params.id, body, metaOf(request));
        return done;
      },
    );
    app.post(
      "/api/merchants/:id/partner/commissions/:commissionId/decision",
      {
        onRequest: manages,
        schema: { params: commissionParams, body: decisionBody, response: { 200: ok } },
      },
      async (request) => {
        await commissions.decide(actorOf(request), request.params, request.body, metaOf(request));
        return done;
      },
    );
    app.post(
      "/api/merchants/:id/partner/commission-end",
      {
        onRequest: manages,
        schema: { params: idParam, body: commissionEndBody, response: { 200: ok } },
      },
      async (request) => {
        const { params, body } = request;
        await commissions.end(actorOf(request), params.id, body.note, metaOf(request));
        return done;
      },
    );

    partnerPortalRoutes(app, context);
    const asks = new PartnerAsks(db, phoneCodesFor(app, db, config));
    app.post(
      "/api/merchant-app/partner-asks/:id/answer",
      {
        onRequest: allowMember("account.own"),
        schema: { params: idParam, body: partnerAnswerBody, response: { 200: ok } },
      },
      async (request) => {
        const { params, body } = request;
        await asks.answer(memberOf(request), params.id, body, metaOf(request));
        return done;
      },
    );
  },
};
