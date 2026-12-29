/**
 * ما يكتب الرسائل ويرسلها. قسم اختياري مطفأ حتى تختار الإدارة شركة الرسائل، ومفتاحه وحده يشغّلها ويوقفها.
 * رمز الدخول ليس منها: يطلبه صاحبه، ويخرج من phone-codes
 */
import { ownMessagesBody, ownMessagesSchema } from "@dahab/shared";
import { allowMember, memberOf } from "../../http/member-guard.ts";
import type { Module } from "../../http/module.ts";
import { createMessages, messagesReach } from "../../lib/messages.ts";
import { Signs } from "../../lib/signs.ts";
import { trackingBase } from "../../lib/tracking-link.ts";
import { tellCustomer } from "./customer-text.ts";
import { PHONE_MESSAGES } from "./phone-switch.ts";
import { sendMessages } from "./sender.ts";
import { isStopped, setStop } from "./stops.service.ts";

const SEND_EVERY = 5000;

export const phoneMessagesModule: Module = {
  name: PHONE_MESSAGES,
  optional: {
    label: "رسائل الهاتف",
    about:
      "رسالة SMS للزبون عندما تتغير حال شحنته، وإعلان الإدارة على هواتف التجار. النصوص في «رسائل الزبائن».",
    before:
      "حساب مدفوع عند شركة الرسائل واسم مرسل مسجل عندها، وثمن الجزء مكتوب في «أرقام العمل والعطل»، ومراجعة النصوص.",
  },
  register(app, { db, config, events, background }) {
    if (messagesReach(config)) {
      const messages = createMessages(config, new Signs(db));
      events.onShipment((tx, happening) => tellCustomer(tx, trackingBase(config), happening));
      background.add({
        ...{ name: "phone_messages", everyMs: SEND_EVERY },
        run: () => sendMessages(db, config, messages),
      });
    }

    const PATH = "/api/merchant-app/phone-messages";
    app.get(
      PATH,
      { onRequest: allowMember("account.own"), schema: { response: { 200: ownMessagesSchema } } },
      async (request) => {
        const member = memberOf(request);
        return db.asMember(member, async (tx) => ({
          isStopped: await isStopped(tx, member.phone),
        }));
      },
    );
    app.put(
      PATH,
      {
        onRequest: allowMember("account.own"),
        schema: { body: ownMessagesBody, response: { 200: ownMessagesSchema } },
      },
      async (request) => {
        const member = memberOf(request);
        const { stop } = request.body;
        // صف باسم رقمه وحده، ولا يقرأ التاجر غيره
        await db.asSystem((tx) => setStop(tx, member.phone, stop, "merchant"));
        return { isStopped: stop };
      },
    );
  },
};
