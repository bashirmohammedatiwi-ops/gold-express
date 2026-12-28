/** رسائل SMS عبر OTPIQ: ‏https://docs.otpiq.com/api-reference/messaging/post */
import { AppError } from "./errors.ts";
import type { Messages } from "./messages.ts";

const URL = "https://api.otpiq.com/api/sms";
const WAIT_MS = 15_000;

interface Account {
  key: string;
  /** اسم الشركة كما سُجل عندهم. فارغ يعني أن الرسالة تصل من رقم عام */
  sender?: string | undefined;
}

/**
 * نصنا كاملاً، لا الرمز وحده: فيه ما يوافق عليه صاحبه ومتى لا يعطيه لأحد.
 * لا نعيد المحاولة: قد تكون الأولى وصلت، ومن لم تصله يطلب غيرها من شاشته.
 */
export const otpiq = ({ key, sender }: Account): Messages => ({
  assertOn: () => undefined,
  send: async (phone, text) => {
    try {
      const answer = await fetch(URL, {
        method: "POST",
        signal: AbortSignal.timeout(WAIT_MS),
        headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
        body: JSON.stringify({
          ...{ phoneNumber: phone.replace(/^0/, "964"), smsType: "custom", provider: "sms" },
          ...{ customMessage: text, senderId: sender },
        }),
      });
      if (!answer.ok) throw new Error(`OTPIQ answered ${answer.status}: ${await reasonOf(answer)}`);
    } catch (cause) {
      throw new MessageNotSent(cause);
    }
  },
});

/** لصاحبها جواب يفهمه، ولنا السبب في السجل */
export class MessageNotSent extends AppError {
  constructor(cause: unknown) {
    super(503, "message_not_sent", "لم تُرسل الرسالة. أعد المحاولة بعد دقيقة");
    this.cause = cause;
  }
}

/** جوابهم قد يعيد الرقم والنص، فلا يدخل السجل منه إلا الخطأ نفسه بلا أرقام */
async function reasonOf(answer: Response): Promise<string> {
  const { error, message } = (await answer.json().catch(() => ({}))) as Record<string, unknown>;
  return String(error ?? message ?? "no reason")
    .replace(/\d{4,}/g, "…")
    .slice(0, 200);
}
