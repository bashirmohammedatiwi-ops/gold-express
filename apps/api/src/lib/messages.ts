/** الرسائل إلى الهواتف. تبديل الشركة المرسلة ملف مثل otpiq.ts وسطر هنا */
import type { Config } from "../config.ts";
import { AppError } from "./errors.ts";
import { otpiq } from "./otpiq.ts";
import { trainingInbox } from "./training-inbox.ts";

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

/** لا رسالة تخرج من نسخة التدريب، ولو اختيرت شركة ترسل */
const shown: Messages = { assertOn: () => undefined, send: trainingInbox.send };

/** هل تصل رسائلنا الهواتف؟ بلا شركة مرسلة يأتي الرمز من تطبيق المصادقة */
export const messagesReach = ({ MESSAGES, TRAINING }: Pick<Config, "MESSAGES" | "TRAINING">) =>
  TRAINING || MESSAGES !== "off";

const refuse = () => {
  throw new AppError(503, "messages_off", "إرسال الرموز غير مفعّل بعد. تواصل معنا");
};
/** ما لا يُفتح إلا بعد أن تصل الرسائل */
export const needsMessages = (what: string) =>
  new AppError(409, "needs_messages", `${what} بعد تشغيل رسائل SMS`);
const unavailable: Messages = { assertOn: refuse, send: async () => refuse() };

export const createMessages = ({
  MESSAGES,
  MESSAGES_KEY,
  MESSAGES_SENDER,
  TRAINING,
}: Pick<Config, "MESSAGES" | "MESSAGES_KEY" | "MESSAGES_SENDER" | "TRAINING">): Messages => {
  if (TRAINING) return shown;
  if (MESSAGES === "otpiq" && MESSAGES_KEY) {
    return otpiq({ key: MESSAGES_KEY, sender: MESSAGES_SENDER });
  }
  return MESSAGES === "print" ? printed : unavailable;
};
