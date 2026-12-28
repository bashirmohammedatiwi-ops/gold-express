/** ما يعمل وحده كل مدة. كل قسم يسجل مهمته، ولا تبدأ دورة قبل أن تنتهي التي قبلها */
import type { Signs } from "./signs.ts";

interface Task {
  name: string;
  everyMs: number;
  run: () => Promise<void>;
  /** لما يبدأ عملاً ولا ينتظره: ينتظره قبل أن يُغلق السيرفر */
  finish?: () => Promise<void>;
}
interface Watched extends Task {
  /** بدأت الآن ولم تنته */
  startedAt: number | null;
  failed: boolean;
}

const BEAT_MS = 60_000;
/** دورة طالت هكذا علقت، وما بعدها ينتظرها بلا خطأ يظهر */
const STUCK_MS = 30 * 60_000;

export class Background {
  readonly #signs: Pick<Signs, "note">;
  readonly #tasks: Watched[] = [];
  readonly #timers: NodeJS.Timeout[] = [];
  readonly #running = new Map<string, Promise<void>>();

  constructor(signs: Pick<Signs, "note">) {
    this.#signs = signs;
  }

  add(task: Task): void {
    this.#tasks.push({ ...task, startedAt: null, failed: false });
  }

  start(onError: (error: unknown, name: string) => void): void {
    for (const task of this.#tasks) {
      this.#every(task.everyMs, () => {
        if (this.#running.has(task.name)) return;
        task.startedAt = Date.now();
        const run = task
          .run()
          .then(
            () => {
              task.failed = false;
            },
            (error) => {
              task.failed = true;
              onError(error, task.name);
            },
          )
          .finally(() => {
            task.startedAt = null;
            this.#running.delete(task.name);
          });
        this.#running.set(task.name, run);
      });
    }
    void this.beat();
    this.#every(BEAT_MS, () => void this.beat());
  }

  /** كل دقيقة: سيرفر المهام حي، وهل مهامه كلها تنجح؟ أيها فشل يقوله السجل */
  async beat(now = Date.now()): Promise<void> {
    const isFine = this.#tasks.every(
      ({ startedAt, failed }) => !failed && (startedAt === null || now - startedAt < STUCK_MS),
    );
    await this.#signs.note("background", true);
    await this.#signs.note("tasks", isFine);
  }

  /** ينتظر ما بدأ، فلا تُغلق القاعدة تحته */
  async stop(): Promise<void> {
    for (const timer of this.#timers) clearInterval(timer);
    await Promise.all(this.#running.values());
    await Promise.all(this.#tasks.map((task) => task.finish?.()));
  }

  /** الآن وليس في موعدها. للاختبارات */
  async runNow(name: string): Promise<void> {
    const task = this.#tasks.find((one) => one.name === name);
    if (!task) throw new Error(`no background task ${name}`);
    await task.run();
    await task.finish?.();
  }

  #every(ms: number, run: () => void): void {
    this.#timers.push(setInterval(run, ms).unref());
  }
}
