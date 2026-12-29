/** رسائل SMS عبر OTPIQ: ‏https://docs.otpiq.com/api-reference/messaging/post */
import { AppError } from "./errors.ts";
import type { Messages } from "./messages.ts";
import type { Signs } from "./signs.ts";

const URL = "https://api.otpiq.com/api/sms";
const WAIT_MS = 15_000;
/** بالدينار. يكفي نحو مئة رسالة، فيبقى وقت للشحن */
const LOW_CREDIT = 25_000;

interface Account {
  key: string;
  /** اسم الشركة كما سُجل عندهم. فارغ يعني أن الرسالة تصل من رقم عام */
  sender?: string | undefined;
}
interface Reply {
  error?: unknown;
  message?: unknown;
  paymentType?: unknown;
  remainingCredit?: unknown;
}

/**
 * نصنا كاملاً، لا الرمز وحده: فيه ما يوافق عليه صاحبه ومتى لا يعطيه لأحد.
 * لا نعيد المحاولة: قد تكون الأولى وصلت، ومن لم تصله يطلب غيرها من شاشته.
 */
export const otpiq = (account: Account, signs: Pick<Signs, "note">): Messages => ({
  assertOn: () => undefined,
  send: async (phone, text) => {
    try {
      const reply = await post(account, phone, text);
      await signs.note("messages", true);
      await signs.note("messages_credit", !isLow(reply));
    } catch (cause) {
      if (!(cause instanceof RefusedNumber)) await signs.note("messages", false);
      throw new MessageNotSent(cause);
    }
  },
});

/** لصاحبها جواب يفهمه، ولنا السبب في السجل */
export class MessageNotSent extends AppError {
  /** هل تنفع إعادتها؟ unsure قد تكون وصلت، فلا تُعاد وحدها */
  readonly why: "number" | "provider" | "unsure";

  constructor(cause: unknown) {
    super(503, "message_not_sent", "لم تُرسل الرسالة. أعد المحاولة بعد دقيقة");
    this.cause = cause;
    this.why =
      cause instanceof RefusedNumber ? "number" : hasNotLeft(cause) ? "provider" : "unsure";
  }
}

/** رقم رفضته الشركة وخدمتها تعمل، فلا يوقظ أحداً */
class RefusedNumber extends Error {}
/** أجابت الشركة بالرفض: رصيد، أو مفتاح، أو اسم مرسل، أو زحمة */
class RefusedMessage extends Error {}

/** رفضتها الشركة، أو لم نصل إلى خادمها أصلاً. غير ذلك خرج من عندنا ولا نعرف ما حدث له */
const NOT_CONNECTED = ["ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN", "UND_ERR_CONNECT_TIMEOUT"];
const hasNotLeft = (cause: unknown): boolean =>
  cause instanceof RefusedMessage ||
  (cause instanceof Error &&
    cause.cause instanceof Error &&
    "code" in cause.cause &&
    NOT_CONNECTED.includes(String(cause.cause.code)));

/** تجيب بـ400 أيضاً حين ينتهي الرصيد أو يُرفض اسم المرسل، وهذه توقف كل الرسائل. نص الخطأ وحده يفرق */
const isAboutNumber = (status: number, reason: string): boolean =>
  status === 400 && reason.startsWith("Phone must be");

async function post({ key, sender }: Account, phone: string, text: string): Promise<Reply> {
  const answer = await fetch(URL, {
    method: "POST",
    signal: AbortSignal.timeout(WAIT_MS),
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({
      ...{ phoneNumber: phone.replace(/^0/, "964"), smsType: "custom", provider: "sms" },
      ...{ customMessage: text, senderId: sender },
    }),
  });
  const reply = (await answer.json().catch(() => ({}))) as Reply;
  if (answer.ok) return reply;
  const reason = reasonIn(reply);
  const why = `OTPIQ answered ${answer.status}: ${reason}`;
  if (isAboutNumber(answer.status, reason)) throw new RefusedNumber(why);
  throw answer.status < 500 ? new RefusedMessage(why) : new Error(why);
}

/** جوابهم قد يعيد الرقم والنص، فلا يدخل السجل منه إلا الخطأ نفسه بلا أرقام */
const reasonIn = ({ error, message }: Reply): string =>
  String(error ?? message ?? "no reason")
    .replace(/\d{4,}/g, "…")
    .slice(0, 200);

const isLow = ({ paymentType, remainingCredit }: Reply): boolean =>
  paymentType !== "postpaid" && typeof remainingCredit === "number" && remainingCredit < LOW_CREDIT;
