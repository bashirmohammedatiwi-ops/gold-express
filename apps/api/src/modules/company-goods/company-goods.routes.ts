/** بضاعة صارت للشركة: أين هي، ومن يقرر بيعها أو إتلافها، ومن نفذه */
import {
  companyGoodsFileSchema,
  companyGoodsListSchema,
  companyGoodsQuery,
  goodsPhotoQuery,
  goodsProposalBody,
  goodsStepBody,
  idParam,
  type Permission,
  PHOTO_LIMITS,
} from "@dahab/shared";
import { actorOf, allow, metaOf } from "../../http/guards.ts";
import { done, type Module, ok } from "../../http/module.ts";
import { invalidField } from "../../lib/errors.ts";
import { OperationsService } from "../shipments/operations.service.ts";
import { companyGoodsExports } from "./company-goods.exports.ts";
import { CompanyGoodsService } from "./company-goods.service.ts";
import { askForLateGoods } from "./goods-late.ts";
import { GoodsPhotos } from "./goods-photos.ts";
import { GOODS_READERS } from "./goods-rules.ts";
import { goodsFile, listCompanyGoods } from "./goods-view.ts";

const HOUR = 3_600_000;
const WORKERS: [Permission, ...Permission[]] = [
  "compensations.propose",
  "compensations.approve",
  "shipments.store",
  "cash.receive",
];

export const companyGoodsModule: Module = {
  name: "company-goods",
  register(app, { db, events, exporter, photos, background }) {
    const goods = new CompanyGoodsService(db, new OperationsService(db, events));
    const pictures = new GoodsPhotos(db, photos);
    background.add({ name: "late_goods", everyMs: HOUR, run: () => askForLateGoods(db) });

    app.get(
      "/api/company-goods",
      {
        onRequest: allow(...GOODS_READERS),
        schema: { querystring: companyGoodsQuery, response: { 200: companyGoodsListSchema } },
      },
      async (request) => listCompanyGoods(db, actorOf(request), request.query),
    );
    app.get(
      "/api/company-goods/:id",
      {
        onRequest: allow(...GOODS_READERS),
        schema: { params: idParam, response: { 200: companyGoodsFileSchema } },
      },
      async (request) => goodsFile(db, actorOf(request), request.params.id),
    );
    app.post(
      "/api/company-goods/:id/decisions",
      {
        onRequest: allow("compensations.propose"),
        schema: { params: idParam, body: goodsProposalBody, response: { 200: ok } },
      },
      async (request) => {
        const { params, body } = request;
        await goods.propose(actorOf(request), params.id, body, metaOf(request));
        return done;
      },
    );
    app.post(
      "/api/company-goods/:id/steps",
      {
        onRequest: allow(...WORKERS),
        schema: { params: idParam, body: goodsStepBody, response: { 200: ok } },
      },
      async (request) => {
        const { params, body } = request;
        await goods.step(actorOf(request), params.id, body, metaOf(request));
        return done;
      },
    );
    app.post(
      "/api/company-goods/:id/photos",
      {
        onRequest: allow("compensations.propose", "shipments.store"),
        bodyLimit: PHOTO_LIMITS.paperBytes,
        schema: { params: idParam, querystring: goodsPhotoQuery, response: { 200: ok } },
      },
      async (request) => {
        const { params, query, body } = request;
        if (!Buffer.isBuffer(body)) throw invalidField("photo", "أرفق صورة");
        const sent = { photo: body, isRecord: query.record === "true" };
        await pictures.add(actorOf(request), params.id, sent, metaOf(request));
        return done;
      },
    );
    companyGoodsExports(app, exporter, db);
  },
};
