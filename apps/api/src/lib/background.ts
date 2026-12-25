/** ما يعمل وحده كل مدة. كل قسم يسجل مهمته، ولا تبدأ دورة قبل أن تنتهي التي قبلها */
interface Task {
  name: string;
  everyMs: number;
  run: () => Promise<void>;
}

export class Background {
  readonly #tasks: Task[] = [];
  readonly #timers: NodeJS.Timeout[] = [];
  readonly #running = new Map<string, Promise<void>>();

  add(task: Task): void {
    this.#tasks.push(task);
  }

  start(onError: (error: unknown, name: string) => void): void {
    for (const task of this.#tasks) {
      const timer = setInterval(() => {
        if (this.#running.has(task.name)) return;
        const run = task
          .run()
          .catch((error) => onError(error, task.name))
          .finally(() => this.#running.delete(task.name));
        this.#running.set(task.name, run);
      }, task.everyMs);
      this.#timers.push(timer.unref());
    }
  }

  /** ينتظر ما بدأ، فلا تُغلق القاعدة تحته */
  async stop(): Promise<void> {
    for (const timer of this.#timers) clearInterval(timer);
    await Promise.all(this.#running.values());
  }

  /** الآن وليس في موعدها. للاختبارات */
  async runNow(name: string): Promise<void> {
    const task = this.#tasks.find((one) => one.name === name);
    if (!task) throw new Error(`no background task ${name}`);
    await task.run();
  }
}
