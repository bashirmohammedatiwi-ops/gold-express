/** بصمة هاتف الزبون: تُحفظ مكان الرقم، وتكفي لمعرفة أنه هو */
import { fingerprint } from "../../lib/crypto.ts";

export class PhoneMarks {
  readonly #keys: readonly [Buffer, ...Buffer[]];

  constructor(keys: readonly [Buffer, ...Buffer[]]) {
    this.#keys = keys;
  }

  /** تُكتب بها السجلات الجديدة */
  of(phone: string): string {
    return this.#with(phone, this.#keys[0]);
  }

  /** ومعها بصمته بالمفتاح السابق، فلا يُنسى طلب زبون إذا تبدل المفتاح */
  every(phone: string): string[] {
    return this.#keys.map((key) => this.#with(phone, key));
  }

  #with = (phone: string, key: Buffer) => fingerprint(`customer-phone:${phone}`, key);
}
