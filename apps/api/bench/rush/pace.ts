/** كل طلب يبدأ في موعده ولو تأخر الذي قبله، ووقته من موعده، كما يحسبه من ينتظر */
import { setTimeout as pause } from "node:timers/promises";

export interface Job {
  name: string;
  perSecond: number;
  target: number;
  /** يرجع سبب الخطأ، أو null. وبلا جواب إذا لم يكن الآن ما يُعمل */
  run: () => Promise<string | null> | undefined;
}
export interface Pace {
  startAt: number;
  seconds: number;
  /** ثوانٍ يزيد فيها العمل من لا شيء إلى كامله، كما يبدأ الصباح. لا تُحسب من المدة */
  growsFor?: number;
  /** ما سمعه الناس من أخطاء، وكم مرة */
  errors: Map<string, number>;
  /** هل يدخل هذا الوقت في القياس؟ وثانيته من بدايته */
  counts: (waited: number, second: number) => boolean;
}

export async function repeat(
  { name, perSecond, run }: Job,
  { startAt, seconds, growsFor = 0, errors, counts }: Pace,
): Promise<number[]> {
  const times: number[] = [];
  const running: Promise<void>[] = [];
  for (let turn = 0; turn < (seconds + growsFor / 2) * perSecond; turn++) {
    const done = turn / perSecond;
    const second = done < growsFor / 2 ? Math.sqrt(2 * growsFor * done) : done + growsFor / 2;
    const due = startAt + second * 1000;
    await pause(Math.max(0, due - performance.now()));
    const asked = run();
    if (!asked) continue;
    running.push(
      asked
        .catch((error: Error) => error.message)
        .then((error) => {
          const waited = performance.now() - due;
          if (counts(waited, second)) times.push(waited);
          if (error) addError(errors, name, error);
        }),
    );
  }
  await Promise.all(running);
  return times;
}

export const addError = (errors: Map<string, number>, name: string, error: string) =>
  errors.set(`${name}: ${error}`, (errors.get(`${name}: ${error}`) ?? 0) + 1);
