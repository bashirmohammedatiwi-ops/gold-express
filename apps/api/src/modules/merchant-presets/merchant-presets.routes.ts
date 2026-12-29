import {
  idParam,
  ownOrderPresetsSchema,
  ownOrderTemplateBody,
  ownOrderTemplateSchema,
  ownPresetsQuery,
  ownSalesChannelBody,
  ownSalesChannelSchema,
} from "@dahab/shared";
import { metaOf } from "../../http/guards.ts";
import { allowMember, createsShipments, memberOf } from "../../http/member-guard.ts";
import { done, type Module, ok } from "../../http/module.ts";
import { MerchantPresets } from "./merchant-presets.service.ts";

const base = "/api/merchant-app";
export const merchantPresetsModule: Module = {
  name: "merchant-presets",
  register(app, { db }) {
    const service = new MerchantPresets(db);
    app.get(
      `${base}/presets`,
      {
        onRequest: allowMember("shipments.read", "shipments.create"),
        schema: { querystring: ownPresetsQuery, response: { 200: ownOrderPresetsSchema } },
      },
      async (req) => service.list(memberOf(req), req.query.storeId),
    );
    app.post(
      `${base}/templates`,
      {
        onRequest: createsShipments,
        schema: { body: ownOrderTemplateBody, response: { 201: ownOrderTemplateSchema } },
      },
      async (req, reply) =>
        reply.status(201).send(await service.template(memberOf(req), req.body, metaOf(req))),
    );
    app.post(
      `${base}/channels`,
      {
        onRequest: createsShipments,
        schema: { body: ownSalesChannelBody, response: { 201: ownSalesChannelSchema } },
      },
      async (req, reply) =>
        reply.status(201).send(await service.channel(memberOf(req), req.body, metaOf(req))),
    );
    for (const kind of ["templates", "channels"] as const) {
      app.delete(
        `${base}/${kind}/:id`,
        {
          onRequest: allowMember("shipments.create"),
          schema: { params: idParam, response: { 200: ok } },
        },
        async (req) => {
          await service.disable(memberOf(req), kind, req.params.id, metaOf(req));
          return done;
        },
      );
    }
  },
};
