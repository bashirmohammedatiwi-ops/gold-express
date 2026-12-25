/** حلقات العمل الدوري: كل صف وحده، وما فشل منها لا يوقف ما بعده */

/** ما يُقرأ في المرة الواحدة. وتستمر الدورة حتى تفرغ */
export const BATCH = 200;

/** يكمل كلها، ثم يرفع ما فشل معاً ليُسجَّل */
export async function inTurn<T>(all: readonly T[], act: (one: T) => Promise<unknown>) {
  const failures: unknown[] = [];
  for (const one of all) {
    try {
      await act(one);
    } catch (error) {
      failures.push(error);
    }
  }
  throwAll(failures);
}

/** أعمال دورة واحدة لا يعتمد بعضها على بعض */
export const allOf = (...works: (() => Promise<unknown>)[]) => inTurn(works, (work) => work());

/** page تقرأ BATCH مما رقمه بعد after، بترتيب رقمه. فما فشل لا يُعاد في الدورة نفسها ولا يسد ما بعده */
export async function drain<T extends { id: number }>(
  page: (after: number) => Promise<T[]>,
  act: (one: T) => Promise<unknown>,
): Promise<void> {
  const failures: unknown[] = [];
  let found: T[];
  let after = 0;
  do {
    found = await page(after);
    after = found.at(-1)?.id ?? after;
    await inTurn(found, act).catch((error: AggregateError) => failures.push(...error.errors));
  } while (found.length === BATCH);
  throwAll(failures);
}

function throwAll(failures: unknown[]): void {
  if (failures.length > 0) throw new AggregateError(failures, `${failures.length} failed`);
}
