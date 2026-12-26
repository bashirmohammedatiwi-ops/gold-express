/** عمل ثقيل يمر واحداً بعد واحد، في خيط مستقل، فلا يأخذ معالجات السيرفر من العمل اليومي */
import { Worker } from "node:worker_threads";
import { AppError } from "./errors.ts";

export class Turns {
  readonly #most: number;
  readonly #busyMessage: string;
  #waiting = 0;
  #last: Promise<unknown> = Promise.resolve();

  /** بعد most ينتظرون في السيرفر الواحد نطلب من المستخدم أن يعيد المحاولة */
  constructor(most: number, busyMessage: string) {
    this.#most = most;
    this.#busyMessage = busyMessage;
  }

  async take<T>(run: () => Promise<T>): Promise<T> {
    if (this.#waiting >= this.#most) throw new AppError(503, "exports_busy", this.#busyMessage);
    this.#waiting += 1;
    const turn = this.#last.then(run);
    this.#last = turn.catch(() => undefined);
    try {
      return await turn;
    } finally {
      this.#waiting -= 1;
    }
  }
}

/** خيط لعمل واحد ثم ينتهي، فتعود ذاكرته كلها */
export function inWorker(file: URL, workerData: unknown): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(file, { workerData });
    worker.once("message", (bytes: Uint8Array) => resolve(Buffer.from(bytes)));
    worker.once("error", reject);
    worker.once("exit", (code) => reject(new Error(`worker stopped with code ${code}`)));
  });
}
