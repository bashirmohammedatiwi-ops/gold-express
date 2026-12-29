/** ما يفتحه الشريك من بوابته عن تجاره. يقرأ باسمهم ولا يغيّر طلباتهم من هنا: نظامه يرسلها */
import {
  idParam,
  merchantOrdersQuery,
  numberParam,
  ownDueListQuery,
  ownDueListSchema,
  ownMerchantBody,
  ownMerchantFileSchema,
  ownMerchantListQuery,
  ownMerchantListSchema,
  ownShipmentListSchema,
  ownShipmentSchema,
  partnerOverviewSchema,
} from "@dahab/shared";
import { z } from "zod";
import { metaOf } from "../../http/guards.ts";
import { allowMember, memberOf } from "../../http/member-guard.ts";
import type { App, ModuleContext } from "../../http/module.ts";
import { trackingBase } from "../../lib/tracking-link.ts";
import { OwnMoneyService } from "../merchant-money/own-money.service.ts";
import { OwnShipmentsReader } from "../merchant-shipments/own-shipments.reader.ts";
import { PartnerLinks } from "./partner-links.ts";
import { partnerPortalExports } from "./partner-portal.exports.ts";
import { PartnerPortal } from "./partner-portal.service.ts";

const BASE = "/api/merchant-app/partner";

export function partnerPortalRoutes(
  app: App,
  { db, config, memberExporter }: Pick<ModuleContext, "db" | "config" | "memberExporter">,
): void {
  const reader = new OwnShipmentsReader(db, trackingBase(config));
  const portal = new PartnerPortal(db, reader, new OwnMoneyService(db));
  partnerPortalExports(app, memberExporter, portal);
  const reads = allowMember("shipments.read", "money.use");
  const orders = allowMember("shipments.read");

  app.get(
    BASE,
    { onRequest: reads, schema: { response: { 200: partnerOverviewSchema } } },
    async (request) => portal.overview(memberOf(request)),
  );
  app.get(
    `${BASE}/merchants`,
    {
      onRequest: reads,
      schema: { querystring: ownMerchantListQuery, response: { 200: ownMerchantListSchema } },
    },
    async (request) => portal.merchants(memberOf(request), request.query),
  );
  app.get(
    `${BASE}/merchants/:id`,
    { onRequest: reads, schema: { params: idParam, response: { 200: ownMerchantFileSchema } } },
    async (request) => portal.merchant(memberOf(request), request.params.id),
  );
  app.get(
    `${BASE}/merchants/:id/shipments`,
    {
      onRequest: orders,
      schema: {
        params: idParam,
        querystring: merchantOrdersQuery,
        response: { 200: ownShipmentListSchema },
      },
    },
    async (request) => portal.orders(memberOf(request), request.params.id, request.query),
  );
  app.get(
    `${BASE}/merchants/:id/shipments/:number`,
    {
      onRequest: orders,
      schema: { params: idParam.extend(numberParam.shape), response: { 200: ownShipmentSchema } },
    },
    async (request) => portal.order(memberOf(request), request.params.id, request.params.number),
  );
  app.get(
    `${BASE}/merchants/:id/dues`,
    {
      onRequest: allowMember("money.use"),
      schema: {
        params: idParam,
        querystring: ownDueListQuery,
        response: { 200: ownDueListSchema },
      },
    },
    async (request) => portal.dues(memberOf(request), request.params.id, request.query),
  );

  const links = new PartnerLinks(db);
  app.post(
    `${BASE}/merchants`,
    {
      // يفتح حساباً باسم غيره، أو يطلب أن يرى حساباً
      onRequest: allowMember("account.own"),
      schema: {
        body: ownMerchantBody,
        response: { 200: z.object({ merchantId: z.number().int().nullable() }) },
      },
    },
    async (request) => {
      const { reference, ...body } = request.body;
      const input = { ...body, reference: reference ?? body.phone };
      const { link } = await links.add(memberOf(request), input, metaOf(request));
      return { merchantId: link.status === "active" ? link.merchantId : null };
    },
  );
}
