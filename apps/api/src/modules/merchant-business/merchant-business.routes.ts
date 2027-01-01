/** عمل التاجر كما يقرؤه من تطبيقه: أسعاره، وزبائنه هو، وتقرير أيامه */
import {
  ownBusinessReportQuery,
  ownBusinessReportSchema,
  ownCustomerListQuery,
  ownCustomerListSchema,
  ownFeesSchema,
  ownPricesQuery,
  ownPricesSchema,
} from "@dahab/shared";
import { allowMember, memberOf } from "../../http/member-guard.ts";
import type { Module } from "../../http/module.ts";
import { PhoneMarks } from "../customers/phone-marks.ts";
import { merchantBusinessExports } from "./merchant-business.exports.ts";
import { ownCustomers } from "./own-customer-list.ts";
import { ownFees, ownPrices } from "./own-prices.ts";
import { ownReport } from "./own-report.ts";

export const merchantBusinessModule: Module = {
  name: "merchant-business",
  register(app, { db, config, memberExporter }) {
    const marks = new PhoneMarks(config.SECRETS_KEYS);
    merchantBusinessExports(app, memberExporter, { db, marks });

    app.get(
      "/api/merchant-app/prices",
      {
        onRequest: allowMember("fee.read"),
        schema: { querystring: ownPricesQuery, response: { 200: ownPricesSchema } },
      },
      async (request) => ownPrices(db, memberOf(request), request.query.storeId),
    );
    app.get(
      "/api/merchant-app/fees",
      {
        onRequest: allowMember("fee.read"),
        schema: { querystring: ownPricesQuery, response: { 200: ownFeesSchema } },
      },
      async (request) => ownFees(db, memberOf(request), request.query.storeId),
    );
    app.get(
      "/api/merchant-app/customer-list",
      {
        onRequest: allowMember("shipments.read"),
        schema: { querystring: ownCustomerListQuery, response: { 200: ownCustomerListSchema } },
      },
      async (request) => ownCustomers(db, marks, memberOf(request), request.query),
    );
    app.get(
      "/api/merchant-app/report",
      {
        onRequest: allowMember("shipments.read"),
        schema: {
          querystring: ownBusinessReportQuery,
          response: { 200: ownBusinessReportSchema },
        },
      },
      async (request) => ownReport(db, memberOf(request), request.query),
    );
  },
};
