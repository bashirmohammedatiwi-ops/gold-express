/** ما يجهّزه التاجر مرة: بضاعته المحفوظة، ومتاجره */
import {
  idParam,
  type OwnGood,
  ownGoodBody,
  ownGoodEditBody,
  ownGoodSchema,
  ownStoreAddedSchema,
  ownStoreBody,
  ownStoreEditBody,
  ownStoreSchema,
} from "@dahab/shared";
import { z } from "zod";
import { type Column, sheet } from "../../exports/document.ts";
import { metaOf } from "../../http/guards.ts";
import { allowMember, memberOf } from "../../http/member-guard.ts";
import type { Module } from "../../http/module.ts";
import { OwnGoods } from "./own-goods.ts";
import { OwnStores } from "./own-stores.ts";

const GOODS: Column<OwnGood>[] = [
  { label: "البضاعة", width: 34, value: (g) => g.name },
  { label: "الثمن (د.ع)", kind: "number", value: (g) => g.price },
  { label: "الحالة", value: (g) => (g.isActive ? "تُختار للطلبات" : "مخفية") },
];

export const merchantShopModule: Module = {
  name: "merchant-shop",
  register(app, { db, memberExporter }) {
    const goods = new OwnGoods(db);
    const stores = new OwnStores(db);
    const writes = allowMember("shipments.create");
    const owns = allowMember("account.own");

    app.get(
      "/api/merchant-app/goods",
      { onRequest: writes, schema: { response: { 200: z.array(ownGoodSchema) } } },
      async (request) => goods.list(memberOf(request)),
    );
    app.post(
      "/api/merchant-app/goods",
      { onRequest: writes, schema: { body: ownGoodBody, response: { 201: ownGoodSchema } } },
      async (request, reply) =>
        reply.status(201).send(await goods.add(memberOf(request), request.body, metaOf(request))),
    );
    app.put(
      "/api/merchant-app/goods/:id",
      {
        onRequest: writes,
        schema: { params: idParam, body: ownGoodEditBody, response: { 200: ownGoodSchema } },
      },
      async (request) =>
        goods.edit(memberOf(request), request.params.id, request.body, metaOf(request)),
    );
    memberExporter.route(app, {
      name: "my-goods",
      powers: ["shipments.create"],
      query: z.object({}),
      read: async (member) => ({
        title: "بضاعتي",
        sheets: [sheet("البضاعة", GOODS, await goods.list(member))],
      }),
    });

    app.get(
      "/api/merchant-app/stores",
      { onRequest: owns, schema: { response: { 200: z.array(ownStoreSchema) } } },
      async (request) => stores.list(memberOf(request)),
    );
    app.post(
      "/api/merchant-app/stores",
      { onRequest: owns, schema: { body: ownStoreBody, response: { 201: ownStoreAddedSchema } } },
      async (request, reply) =>
        reply.status(201).send(await stores.add(memberOf(request), request.body, metaOf(request))),
    );
    app.put(
      "/api/merchant-app/stores/:id",
      {
        onRequest: owns,
        schema: {
          params: idParam,
          body: ownStoreEditBody,
          response: { 200: z.array(ownStoreSchema) },
        },
      },
      async (request) =>
        stores.edit(memberOf(request), request.params.id, request.body, metaOf(request)),
    );
  },
};
