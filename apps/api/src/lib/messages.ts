/** الرسائل إلى الهواتف. الشركة المرسلة تُختار مع التطبيق، وتبديلها صنف جديد هنا فقط */
import type { Config } from "../config.ts";
import { AppError } from "./errors.ts";

export interface Messages {
  /** يُسأل قبل النظر في الرقم، فلا يعرف السائل من الخطأ أن للرقم حساباً */
  assertOn(): void;
  send(phone: string, text: string): Promise<void>;
}

/** للتجربة وحدها: الرسالة تُطبع ولا ترسل */
const printed: Messages = {
  assertOn: () => undefined,
  send: async (phone, text) => console.info(`[message to ${phone}] ${text}`),
};

const refuse = () => {
  throw new AppError(503, "messages_off", "إرسال الرموز غير مفعّل بعد. تواصل معنا");
};
const unavailable: Messages = { assertOn: refuse, send: async () => refuse() };

export const createMessages = ({ MESSAGES }: Pick<Config, "MESSAGES">): Messages =>
  MESSAGES === "print" ? printed : unavailable;
