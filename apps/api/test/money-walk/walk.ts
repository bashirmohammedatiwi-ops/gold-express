/** ما يعرفه يوم واحد عن نفسه: النرد، وما في كل يد من نقد، وما يُقرأ قبل كل خطوة */
import type { Company } from "./company.ts";
import { dice } from "./dice.ts";
import type { Employee, Parcel } from "./parts.ts";

export type Walk = ReturnType<typeof newWalk>;

export function newWalk(company: Company, seed: number) {
  const { w, one, all, couriers } = company;
  const roll = dice(seed);
  const cash = new Map<string, number>();
  const move = (place: string, change: number) => cash.set(place, (cash.get(place) ?? 0) + change);
  const closed = new Set<number>();
  const counting = new Map<number, number>();
  /** أجرة دفعها من رفضها. نتيجة أخرى للشحنة قبل العدّ تلغيها */
  const doorFees = new Map<number, { courier: string | null; fee: number }>();

  const fromBox = async ({ id, branchId }: Pick<Employee, "id" | "branchId">) =>
    Number(
      (
        await one<{ balance: string }>(
          "select balance from accounts where kind = 'cash_box' and user_id = $1 and branch_id is not distinct from $2",
          [id, branchId],
        )
      )?.balance ?? 0,
    );

  /** ما يُنهي الورقة أقل من غيره، فلا تنتهي كلها قبل أن يتحرك مالها */
  const usually = <T extends string>(names: readonly T[], endings: readonly T[]): T => {
    const usual = names.filter((name) => !endings.includes(name));
    return roll.pick(usual.length > 0 && roll.chance(0.9) ? usual : names);
  };
  /** يفتح الورقة من له خطوة فيها الآن. ومرة من لا خطوة له، ليُجرّب المنع */
  async function openBy<T>(
    people: readonly Employee[],
    path: string,
    stepsOf: (file: T) => number,
  ) {
    const isAny = roll.chance(0.1);
    let left = [...people];
    while (left.length > 0) {
      const by = roll.pick(left);
      left = left.filter((one) => one !== by);
      const seen = await w.call(by.cookie, "GET", `/api/${path}`);
      if (seen.statusCode !== 200) continue;
      const file = seen.json<T>();
      if (isAny || stepsOf(file) > 0) return { by, file };
    }
    return null;
  }

  const parcels = (where: string, values: unknown[] = []) =>
    all<Parcel>(
      `select s.number, s.id, s.status, s.direction, s.cod_amount::int as cash, s.fee::int as fee,
         s.holder_user_id as holder, s.merchant_id as shop, s.pieces
       from shipments s where ${where} order by s.id`,
      values,
    );
  const someParcel = async (where: string, values: unknown[] = []) => {
    const found = await parcels(where, values);
    return found.length ? roll.pick(found) : null;
  };
  const courierOf = (id: string | null) =>
    couriers.find((one) => one.id === id) ?? roll.pick(couriers);
  return {
    ...{ ...company, roll, cash, move, closed, counting, doorFees },
    ...{ fromBox, usually, openBy, parcels, someParcel, courierOf },
  };
}
