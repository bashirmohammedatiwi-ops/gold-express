/**
 * ما يكتب الرسائل ويرسلها. قسم اختياري مطفأ حتى تختار الإدارة شركة الرسائل، ومفتاحه وحده يشغّلها ويوقفها.
 * رمز الدخول ليس منها: يطلبه صاحبه، ويخرج من phone-codes
 */
import type { Module } from "../../http/module.ts";
import { createMessages, messagesReach } from "../../lib/messages.ts";
import { Signs } from "../../lib/signs.ts";
import { trackingBase } from "../../lib/tracking-link.ts";
import { tellCustomer } from "./customer-text.ts";
import { PHONE_MESSAGES } from "./phone-switch.ts";
import { sendMessages } from "./sender.ts";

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
  register(_app, { db, config, events, background }) {
    if (!messagesReach(config)) return;
    const messages = createMessages(config, new Signs(db));
    events.onShipment((tx, happening) => tellCustomer(tx, trackingBase(config), happening));
    background.add({
      ...{ name: "phone_messages", everyMs: SEND_EVERY },
      run: () => sendMessages(db, config, messages),
    });
  },
};
