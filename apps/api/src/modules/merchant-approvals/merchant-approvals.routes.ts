/** ما لا يسري في حساب التاجر والرسائل مغلقة قبل أن تتصل به الإدارة العامة: تفعيل حسابه، ومن يستلم ماله */
import {
  activationPageSchema,
  activationSchema,
  activationStartBody,
  activationStartedSchema,
  callDecisionBody,
  idParam,
  type MerchantApprovals,
  merchantApprovalsSchema,
  ownActivationPageSchema,
  PHOTO_LIMITS,
} from "@dahab/shared";
import type { Db } from "../../db/client.ts";
import { merchantActivations } from "../../db/schema/index.ts";
import { actorOf, allow, metaOf } from "../../http/guards.ts";
import { allowMember, memberOf } from "../../http/member-guard.ts";
import { type App, done, type Module, ok } from "../../http/module.ts";
import type { Actor } from "../../lib/actor.ts";
import { invalidField } from "../../lib/errors.ts";
import { codesByMessage } from "../../lib/messages.ts";
import { ActivationPapers, sendActivationPaper } from "./activation-paper.ts";
import { readActivations, WAITS_FOR_OFFICE } from "./activation-view.ts";
import { Activations } from "./activations.service.ts";
import { untriedFirst } from "./calls.ts";
import { merchantApprovalExports } from "./merchant-approvals.exports.ts";
import { ownActivation } from "./own-activation.ts";
import { decidePayee, readPayeeRequests } from "./payee-requests.ts";

const MOST_SHOWN = 200;

export const merchantApprovalsModule: Module = {
  name: "merchant-approvals",
  register(app, { db, config, photos, exporter }) {
    const linksApp = config.SIGN_IN_CODES === "on";
    activationRoutes(app, new Activations(db, { isNeeded: !codesByMessage(config), linksApp }));
    paperRoutes(app, db, new ActivationPapers(db, photos), linksApp);
    merchantApprovalExports(app, exporter, (actor, limit) => waiting(db, actor, limit));

    app.get(
      "/api/merchant-app/activation",
      {
        onRequest: allowMember("shipments.create"),
        schema: { response: { 200: ownActivationPageSchema } },
      },
      async (request) => ({ now: await ownActivation(db, memberOf(request)) }),
    );
    app.get(
      "/api/merchant-approvals",
      {
        onRequest: allow("merchants.read"),
        schema: { response: { 200: merchantApprovalsSchema } },
      },
      async (request) => waiting(db, actorOf(request), MOST_SHOWN),
    );
    app.post(
      "/api/payee-requests/:id/decision",
      {
        onRequest: allow("merchants.write"),
        schema: { params: idParam, body: callDecisionBody, response: { 200: ok } },
      },
      async (request) => {
        const { params, body } = request;
        await decidePayee(db, actorOf(request), params.id, body, metaOf(request));
        return done;
      },
    );
  },
};

/** الأقدم أولاً. مدير الفرع يرى ما ينتظر من تجاره */
const waiting = (db: Db, actor: Actor, limit: number): Promise<MerchantApprovals> =>
  db.asActor(actor, async (tx) => ({
    activations: await readActivations(tx, actor, {
      where: WAITS_FOR_OFFICE,
      order: untriedFirst(merchantActivations),
      limit,
    }),
    payees: await readPayeeRequests(tx, limit),
  }));

function activationRoutes(app: App, activations: Activations): void {
  app.get(
    "/api/merchants/:id/activation",
    {
      onRequest: allow("merchants.read"),
      schema: { params: idParam, response: { 200: activationPageSchema } },
    },
    async (request) => activations.page(actorOf(request), request.params.id),
  );
  app.post(
    "/api/merchants/:id/activation",
    {
      onRequest: allow("merchants.write"),
      schema: {
        ...{ params: idParam, body: activationStartBody },
        response: { 200: activationStartedSchema },
      },
    },
    async (request) => {
      const { params, body } = request;
      return activations.start(actorOf(request), params.id, body.phone, metaOf(request));
    },
  );
  app.post(
    "/api/activations/:id/decision",
    {
      onRequest: allow("merchants.write"),
      schema: { params: idParam, body: callDecisionBody, response: { 200: ok } },
    },
    async (request) => {
      const { params, body } = request;
      await activations.decide(actorOf(request), params.id, body, metaOf(request));
      return done;
    },
  );
}

function paperRoutes(app: App, db: Db, papers: ActivationPapers, linksApp: boolean): void {
  app.get(
    "/api/activations/:id/paper",
    { onRequest: allow("merchants.write"), schema: { params: idParam } },
    async (request, reply) =>
      sendActivationPaper(reply, db, actorOf(request), { id: request.params.id, linksApp }),
  );
  app.post(
    "/api/activations/:id/paper",
    {
      onRequest: allow("merchants.write"),
      bodyLimit: PHOTO_LIMITS.paperBytes,
      schema: { params: idParam, response: { 200: activationSchema } },
    },
    async (request) => {
      if (!Buffer.isBuffer(request.body)) throw invalidField("photo", "أرسل صورة الورقة");
      return papers.attach(actorOf(request), request.params.id, request.body, metaOf(request));
    },
  );
}
