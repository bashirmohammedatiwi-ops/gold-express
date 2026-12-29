/** إشعارات الربط: أين تصل، وسجلها، من تطبيق التاجر لصاحب الحساب. والإرسال نفسه في الخلفية */
import {
  idParam,
  keyLogSchema,
  signingReplaceBody,
  webhookBody,
  webhookSchema,
  webhookSecretSchema,
} from "@dahab/shared";
import { z } from "zod";
import { metaOf } from "../../http/guards.ts";
import { allowMember, memberOf } from "../../http/member-guard.ts";
import { done, type Module, ok } from "../../http/module.ts";
import { deleteOldEvents } from "./event-reader.ts";
import { readKeyLog } from "./key-log.ts";
import { WebhookSender } from "./sender.ts";
import { tellAboutShipment } from "./tell.ts";
import { forgetStopped, WebhooksService } from "./webhooks.service.ts";

const SEND_EVERY = 2000;
const HOUR = 3_600_000;
const at = "/api/merchant-app/keys/:id";

export const webhooksModule: Module = {
  name: "webhooks",
  register(app, { db, config, events, background }) {
    events.onShipment(tellAboutShipment(config.API_ORIGIN ?? config.WEB_ORIGIN));
    events.onMember(forgetStopped);
    const sender = new WebhookSender(db, config);
    background.add({
      ...{ name: "webhooks", everyMs: SEND_EVERY },
      run: () => sender.tick((error) => app.log.error(error, "sending webhooks failed")),
      finish: () => sender.idle(),
    });
    background.add({ name: "api_events", everyMs: HOUR, run: () => deleteOldEvents(db) });

    const webhooks = new WebhooksService(db, config);
    const onRequest = allowMember("account.own");
    const params = idParam;

    app.get(
      `${at}/webhook`,
      { onRequest, schema: { params, response: { 200: webhookSchema.nullable() } } },
      async (request) => webhooks.get(memberOf(request), request.params.id),
    );
    app.put(
      `${at}/webhook`,
      { onRequest, schema: { params, body: webhookBody, response: { 200: webhookSecretSchema } } },
      async (request, reply) => {
        const { id } = request.params;
        const { url } = request.body;
        reply.header("Cache-Control", "no-store");
        return webhooks.put(memberOf(request), id, url, metaOf(request));
      },
    );
    app.post(
      `${at}/webhook/secret`,
      {
        onRequest,
        schema: { params, body: signingReplaceBody, response: { 200: webhookSecretSchema } },
      },
      async (request, reply) => {
        reply.header("Cache-Control", "no-store");
        const { params: at, body } = request;
        return webhooks.replaceSecret(memberOf(request), at.id, body, metaOf(request));
      },
    );
    for (const step of ["remove", "resume", "ping"] as const) {
      app.post(
        `${at}/webhook/${step}`,
        { onRequest, schema: { params, response: { 200: ok } } },
        async (request) => {
          await webhooks[step](memberOf(request), request.params.id, metaOf(request));
          return done;
        },
      );
    }
    app.get(
      `${at}/log`,
      { onRequest, schema: { params, response: { 200: keyLogSchema } } },
      async (request) => readKeyLog(db, memberOf(request), request.params.id),
    );
    app.post(
      `${at}/deliveries/:deliveryId/resend`,
      {
        onRequest,
        schema: {
          params: params.extend({ deliveryId: z.coerce.number().int().positive() }),
          response: { 200: ok },
        },
      },
      async (request) => {
        const { id, deliveryId } = request.params;
        await webhooks.resend(memberOf(request), id, deliveryId);
        return done;
      },
    );
  },
};
