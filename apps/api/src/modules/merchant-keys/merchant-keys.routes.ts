/** مفاتيح الربط: لصاحب الحساب في تطبيق التاجر، وعندنا للاطلاع والإيقاف */
import {
  idParam,
  idText,
  keyCreateBody,
  keyListSchema,
  keyReplaceBody,
  merchantKeySchema,
  newKeySchema,
  supportNoteBody,
} from "@dahab/shared";
import { z } from "zod";
import { actorOf, allow, metaOf } from "../../http/guards.ts";
import { allowMember, memberOf } from "../../http/member-guard.ts";
import { done, type Module, ok } from "../../http/module.ts";
import { phoneCodesFor } from "../merchant-team/phone-codes.ts";
import { KeysService } from "./keys.service.ts";
import { keysOfMerchant, stopKeyFromHere } from "./our-side.ts";

export const merchantKeysModule: Module = {
  name: "merchant-keys",
  register(app, { db, config, events }) {
    const keys = new KeysService(db, phoneCodesFor(app, db, config), events);
    const onRequest = allowMember("account.own");

    app.get(
      "/api/merchant-app/keys",
      { onRequest, schema: { response: { 200: keyListSchema } } },
      async (request) => ({
        keys: await keys.list(memberOf(request)),
        guideUrl: `${config.WEB_ORIGIN}/developers`,
      }),
    );
    app.post(
      "/api/merchant-app/keys",
      { onRequest, schema: { body: keyCreateBody, response: { 201: newKeySchema } } },
      async (request, reply) => {
        const made = await keys.create(memberOf(request), request.body, metaOf(request));
        return reply.status(201).header("Cache-Control", "no-store").send(made);
      },
    );
    app.post(
      "/api/merchant-app/keys/:id/replace",
      {
        onRequest,
        schema: { params: idParam, body: keyReplaceBody, response: { 200: newKeySchema } },
      },
      async (request, reply) => {
        const { params, body } = request;
        const made = await keys.replace(memberOf(request), params.id, body, metaOf(request));
        return reply.header("Cache-Control", "no-store").send(made);
      },
    );
    for (const [step, path] of [
      ["stop", "stop"],
      ["resume", "resume"],
      ["endOld", "end-old"],
    ] as const) {
      app.post(
        `/api/merchant-app/keys/:id/${path}`,
        { onRequest, schema: { params: idParam, response: { 200: ok } } },
        async (request) => {
          await keys[step](memberOf(request), request.params.id, metaOf(request));
          return done;
        },
      );
    }

    app.get(
      "/api/merchants/:id/keys",
      {
        onRequest: allow("merchants.read"),
        schema: { params: idParam, response: { 200: z.array(merchantKeySchema) } },
      },
      async (request) => keysOfMerchant(db, actorOf(request), request.params.id),
    );
    app.post(
      "/api/merchants/:id/keys/:keyId/stop",
      {
        onRequest: allow("merchant_teams.stop"),
        schema: {
          params: z.object({ id: idText, keyId: idText }),
          body: supportNoteBody,
          response: { 200: ok },
        },
      },
      async (request) => {
        const asked = { ...request.params, ...request.body };
        await stopKeyFromHere(db, events, actorOf(request), asked, metaOf(request));
        return done;
      },
    );
  },
};
