/** الرسائل إلى الهواتف. الشركة المرسلة تُختار مع التطبيق، وتبديلها صنف جديد هنا فقط */
import type { Config } from "../config.ts";
import { AppError } from "./errors.ts";

export interface Messages {
  send(phone: string, text: string): Promise<void>;
}

/** للتجربة وحدها: الرسالة تُطبع ولا ترسل */
const printed: Messages = {
  send: async (phone, text) => console.info(`[message to ${phone}] ${text}`),
};

const unavailable: Messages = {
  send: async () => {
    throw new AppError(503, "messages_off", "إرسال الرموز غير مفعّل بعد. تواصل معنا");
  },
};

export const createMessages = ({ MESSAGES }: Pick<Config, "MESSAGES">): Messages =>
  MESSAGES === "print" ? printed : unavailable;
