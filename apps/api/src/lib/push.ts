/** التنبيه على الهاتف والتطبيق مغلق. تبديل المزوّد ملف مثل fcm.ts وسطر هنا */
import type { Config } from "../config.ts";
import { fcm } from "./fcm.ts";

export interface PushMessage {
  token: string;
  title: string;
  text: string;
  /** ما يفتحه التطبيق إذا ضُغط */
  data: Record<string, string>;
}
export interface Push {
  /**
   * gone: أُزيل التطبيق من الهاتف، فلا يُرسل إليه بعدها. refused: رفضها المزوّد وسيرفضها كل مرة.
   * وما يستحق محاولة أخرى يُرمى خطأ
   */
  send(message: PushMessage): Promise<"sent" | "gone" | "refused">;
}

/** للتجربة وحدها: يُطبع ولا يُرسل */
const printed: Push = {
  async send({ title, text }) {
    console.info(`[push] ${title}: ${text}`);
    return "sent";
  },
};

/** null: مطفأ. التنبيه في التطبيق يبقى كما هو، ولا يخرج شيء من نسخة التدريب */
export function createPush({
  PUSH,
  PUSH_KEY,
  TRAINING,
}: Pick<Config, "PUSH" | "PUSH_KEY" | "TRAINING">): Push | null {
  if (TRAINING || PUSH === "off") return null;
  return PUSH === "fcm" && PUSH_KEY ? fcm(PUSH_KEY) : printed;
}
