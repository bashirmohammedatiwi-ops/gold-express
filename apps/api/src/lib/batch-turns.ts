/**
 * الدفعة تأخذ عدة اتصالات من القاعدة، فلو جاءت عشرات معاً لانتظرها كل من في الشركة. واحدة لكل تاجر
 * في الوقت نفسه، واثنتان في السيرفر كله، والباقي ينتظر دوره.
 */
import { AppError } from "./errors.ts";

const AT_ONCE = 2;
/** ما ينتظر لتاجر واحد. بعدها يُطلب منه أن يعيد لاحقاً */
const MOST_WAITING = 5;

export class BatchTurns {
  readonly #running = new Set<number>();
  readonly #waiting: { merchantId: number; start: () => void }[] = [];

  async run<T>(merchantId: number, work: () => Promise<T>): Promise<T> {
    const his = this.#waiting.filter((one) => one.merchantId === merchantId);
    if (his.length >= MOST_WAITING)
      throw new AppError(429, "busy", "لكم ملفات تُنشأ الآن. حاول بعد دقيقة");
    await new Promise<void>((start) => {
      this.#waiting.push({ merchantId, start });
      this.#next();
    });
    try {
      return await work();
    } finally {
      this.#running.delete(merchantId);
      this.#next();
    }
  }

  /** الأقدم انتظاراً ممن لا دفعة له الآن */
  #next(): void {
    while (this.#running.size < AT_ONCE) {
      const at = this.#waiting.findIndex(({ merchantId }) => !this.#running.has(merchantId));
      const [one] = at === -1 ? [] : this.#waiting.splice(at, 1);
      if (!one) return;
      this.#running.add(one.merchantId);
      one.start();
    }
  }
}

/** دفعات الربط وملفات التطبيق معاً، فالاتصالات واحدة */
export const batchTurns = new BatchTurns();
