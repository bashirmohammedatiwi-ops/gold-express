/**
 * بطاقة الزبون من جهة الإدارة والدعم. تعمل ولو كانت البطاقة مطفأة:
 * الحدود تُضبط قبل التشغيل، ومن طلب إخفاء عنوانه يُحفظ طلبه من اليوم الأول
 */
import {
  customerCardSettingsSchema,
  customerPrivacySchema,
  customerRequestBody,
  idParam,
  merchantCardBody,
  merchantCardSchema,
  SYSTEM_PERMISSION,
} from "@dahab/shared";
import { actorOf, allow, metaOf } from "../../http/guards.ts";
import { done, type Module, ok } from "../../http/module.ts";
import { PhoneMarks } from "../customers/phone-marks.ts";
import { CardSettingsService } from "./card-settings.service.ts";
import { CustomerRequestsService } from "./customer-requests.service.ts";

export const customerPrivacyModule: Module = {
  name: "customer-privacy",
  register(app, { db, config }) {
    const settings = new CardSettingsService(db);
    const requests = new CustomerRequestsService(db, new PhoneMarks(config.SECRETS_KEYS));

    app.get(
      "/api/customer-card/settings",
      {
        onRequest: allow(SYSTEM_PERMISSION),
        schema: { response: { 200: customerCardSettingsSchema } },
      },
      async (request) => settings.get(actorOf(request)),
    );
    app.put(
      "/api/customer-card/settings",
      {
        onRequest: allow(SYSTEM_PERMISSION),
        schema: { body: customerCardSettingsSchema, response: { 200: ok } },
      },
      async (request) => {
        await settings.set(actorOf(request), request.body, metaOf(request));
        return done;
      },
    );
    app.get(
      "/api/merchants/:id/customer-card",
      {
        onRequest: allow("merchants.write"),
        schema: { params: idParam, response: { 200: merchantCardSchema } },
      },
      async (request) => settings.merchant(actorOf(request), request.params.id),
    );
    app.post(
      "/api/merchants/:id/customer-card",
      {
        onRequest: allow("merchants.write"),
        schema: { params: idParam, body: merchantCardBody, response: { 200: ok } },
      },
      async (request) => {
        await settings.change(actorOf(request), request.params.id, request.body, metaOf(request));
        return done;
      },
    );
    app.get(
      "/api/tickets/:id/customer-card",
      {
        onRequest: allow("tickets.work"),
        schema: { params: idParam, response: { 200: customerPrivacySchema } },
      },
      async (request) => requests.get(actorOf(request), request.params.id),
    );
    app.post(
      "/api/tickets/:id/customer-card",
      {
        onRequest: allow("tickets.work"),
        schema: {
          params: idParam,
          body: customerRequestBody,
          response: { 200: customerPrivacySchema },
        },
      },
      async (request) =>
        requests.carryOut(actorOf(request), request.params.id, request.body, metaOf(request)),
    );
  },
};
