/** ما يطلب التاجر تغييره من تطبيقه بعد أن صارت الشحنة عندنا، وتراجعه عنه */
import {
  changeWay,
  mayAskChange,
  namesElsewhere,
  type OwnChangeBody,
  type OwnerCodeSent,
} from "@dahab/shared";
import { type Db, elevated, type Tx } from "../../db/client.ts";
import type { RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { AppError, forbidden } from "../../lib/errors.ts";
import type { Member } from "../../lib/member.ts";
import { knownAreas } from "../areas/open-areas.ts";
import { assertOwn, lockOwn } from "../merchant-shipments/own-shipment-row.ts";
import { mayEdit } from "../merchant-shipments/own-shipment-view.ts";
import { ownerOf } from "../merchant-team/owner-account.ts";
import type { PhoneCodes } from "../merchant-team/phone-codes.ts";
import { waitForOrder } from "../shipments/order-parcels.ts";
import type { ShipmentRow } from "../shipments/shipment-row.ts";
import { currentValue, situationOf } from "./change-facts.ts";
import { endChange, isField, openChangesOf, tellSupport } from "./change-file.ts";
import type { ChangeWriter } from "./change-writer.ts";
import { assertNew, wasAsked } from "./changes.service.ts";
import { mayWithdraw } from "./own-change-view.ts";

/** يستهلك الرمز في معاملة التغيير */
type Proof = (tx: Tx) => Promise<void>;

export class OwnChangesService {
  readonly #db: Db;
  readonly #writer: ChangeWriter;
  readonly #codes: PhoneCodes;

  constructor(db: Db, writer: ChangeWriter, codes: PhoneCodes) {
    this.#db = db;
    this.#writer = writer;
    this.#codes = codes;
  }

  /** يصل هاتف صاحب الحساب، ولو طلبه موظف. يُرجع آخر رقمين منه */
  async sendCode(member: Member, number: string, meta: RequestMeta): Promise<OwnerCodeSent> {
    this.#assertOwnApp(member);
    const phone = await this.#db.asMember(member, async (tx) => {
      await assertOwn(tx, member, number);
      return ownerPhoneOf(tx, member);
    });
    await this.#codes.reserve(phone, "shipment_change", meta.ip);
    await this.#codes.send(phone, "shipment_change", number);
    return { tail: phone.slice(-2), from: this.#codes.from };
  }

  /** byAssistant: جهزه المساعد وأكده صاحبه. طريقه وقواعده كغيره */
  async ask(
    member: Member,
    number: string,
    body: OwnChangeBody,
    meta: RequestMeta,
    { byAssistant = false } = {},
  ): Promise<void> {
    const proof = await this.#prove(member, number, body.code);
    await this.#db.asMember(member, async (tx) => {
      await waitForOrder(tx, number);
      const row = await lockOwn(tx, member, number);
      if (await wasAsked(tx, { askedByMember: member.id }, row, body)) return;
      await this.askIn(tx, member, row, body, meta, { byAssistant, proof });
    });
  }

  /** لمن معه عمل آخر في المعاملة نفسها، وقد أقفل الشحنة. يعود الطريق الذي مر به التغيير */
  async askIn(
    tx: Tx,
    member: Member,
    row: ShipmentRow,
    body: OwnChangeBody,
    meta: RequestMeta,
    { byAssistant = false, proof }: { byAssistant?: boolean; proof?: Proof } = {},
  ): Promise<"now" | "staff"> {
    if (!mayAskChange(member, body.kind)) throw forbidden("ليست لديك صلاحية");
    if (mayEdit(member, row)) {
      throw new AppError(409, "edit_it", "لم نستلمها بعد. عدّلها من صفحتها مباشرة");
    }
    const before = currentValue(body.kind, row);
    assertNew(body.value, before);
    const { way, why } = await this.#wayOf(tx, row, body, proof !== undefined);
    const change = { ...wantedOf(body), requestId: body.requestId, before, byAssistant };
    const byOwner = proof !== undefined;
    if (way === "staff") {
      const saved = await this.#writer.record(tx, { member }, row, change);
      await elevated(tx, () =>
        tellSupport(tx, row, saved, {
          why: why ?? "لم يصل الرمز صاحب الحساب",
          actor: null,
          from: { channel: "app", name: member.fullName },
        }),
      );
    } else {
      await proof?.(tx);
      const after = await elevated(tx, () => this.#writer.apply(tx, { member }, row, change));
      await this.#writer.record(tx, { member }, row, { ...change, byOwner }, after);
    }
    await log(tx, meta, member, "own_shipment.change_asked", row);
    return way;
  }

  withdraw(
    member: Member,
    { number, id }: { number: string; id: number },
    meta: RequestMeta,
  ): Promise<void> {
    return this.#db.asMember(member, async (tx) => {
      await waitForOrder(tx, number);
      const row = await lockOwn(tx, member, number);
      const change = (await openChangesOf(tx, row.id)).find((open) => open.id === id);
      if (!change || !mayWithdraw(member, change)) {
        throw new AppError(409, "already_answered", "عُمل بهذا التغيير أو انتهى. اطلب تغييراً جديداً");
      }
      const { kind, status, before, after, addressFailedAt } = change;
      if (status !== "asked" && isField(kind)) {
        if (currentValue(kind, row) !== after) {
          throw new AppError(409, "changed_since", "تغيرت القيمة بعد طلبك. اطلب تغييراً جديداً");
        }
        const old = { kind, value: before, note: "تراجع التاجر عن التغيير", addressFailedAt };
        await elevated(tx, () => this.#writer.write(tx, { member }, row, old));
      }
      await endChange(tx, id, "withdrawn");
      await log(tx, meta, member, "own_shipment.change_withdrawn", row);
    });
  }

  /** الطريق الذي يمر به الآن. الرفض، ونقص الرمز، خطأ قبل أي تغيير */
  async #wayOf(
    tx: Tx,
    row: ShipmentRow,
    { kind, value, toStaff }: OwnChangeBody,
    isOwnerConfirmed: boolean,
  ): Promise<{ way: "now" | "staff"; why: string | null }> {
    const { facts } = await elevated(tx, async () => {
      const isElsewhere = kind === "address" && namesElsewhere(value, row, await knownAreas(tx));
      return situationOf(tx, row, { isOwnerConfirmed, isElsewhere });
    });
    const { way, why } = changeWay(kind, facts);
    if (way === "no") throw new AppError(409, "change_not_allowed", why);
    if (way !== "owner_code") return { way, why };
    if (toStaff) return { way: "staff", why: null };
    throw new AppError(409, "code_needed", why);
  }

  /** رمز التطبيق لا يقول لأي تغيير هو، فلا يقرؤه صاحبه لغيره */
  #assertOwnApp({ job }: Member): void {
    if (this.#codes.from === "message" || job === "owner") return;
    throw new AppError(409, "owner_only", "يغيّره صاحب الحساب من هاتفه، أو حوّله إلى موظف عندنا");
  }

  /** يفحص الرمز الآن. ما يُرجعه يستهلكه في معاملة التغيير نفسه */
  async #prove(member: Member, number: string, code: string | undefined) {
    if (code === undefined) return undefined;
    this.#assertOwnApp(member);
    const phone = await this.#db.asMember(member, (tx) => ownerPhoneOf(tx, member));
    await this.#codes.assertRight(phone, "shipment_change", code, number);
    return (tx: Tx) => this.#codes.spend(tx, phone, "shipment_change", code, number);
  }
}

const wantedOf = ({ kind, value, reason }: OwnChangeBody) => ({
  asker: "merchant" as const,
  kind,
  value,
  reason,
});

const ownerPhoneOf = async (tx: Tx, { merchantId }: Member): Promise<string> =>
  (await ownerOf(tx, merchantId)).phone;

const log = (
  tx: Tx,
  meta: RequestMeta,
  member: Member,
  action: "own_shipment.change_asked" | "own_shipment.change_withdrawn",
  { number, recipientName }: ShipmentRow,
) =>
  writeAudit(tx, meta, {
    actor: null,
    member,
    merchantId: member.merchantId,
    branchId: member.branchId,
    action,
    entity: { id: number, label: recipientName ?? number },
  });
