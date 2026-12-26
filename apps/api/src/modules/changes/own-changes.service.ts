/** ما يطلب التاجر تغييره من تطبيقه بعد أن صارت الشحنة عندنا، وتراجعه عنه */
import { changeWay, mayAskChange, namesElsewhere, type OwnChangeBody } from "@dahab/shared";
import { and, eq, isNull } from "drizzle-orm";
import { type Db, elevated, onlyRow, type Tx } from "../../db/client.ts";
import { areas, merchantMembers, shipments } from "../../db/schema/index.ts";
import type { RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { AppError, forbidden, notFound } from "../../lib/errors.ts";
import type { Member } from "../../lib/member.ts";
import { shipmentsOfMember } from "../../lib/scope.ts";
import { mayEdit } from "../merchant-shipments/own-shipment-view.ts";
import type { PhoneCodes } from "../merchant-team/phone-codes.ts";
import { SHIPMENT_LOCK, type ShipmentRow } from "../shipments/shipment-row.ts";
import { currentValue, situationOf } from "./change-facts.ts";
import { endChange, isField, openChangesOf, tellSupport } from "./change-file.ts";
import type { ChangeWriter } from "./change-writer.ts";
import { assertNew, wasAsked } from "./changes.service.ts";
import { mayWithdraw } from "./own-change-view.ts";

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
  async sendCode(member: Member, number: string, meta: RequestMeta): Promise<{ tail: string }> {
    const phone = await this.#db.asMember(member, async (tx) => {
      await assertSees(tx, member, number);
      return ownerPhoneOf(tx, member);
    });
    await this.#codes.reserve(phone, "shipment_change", meta.ip);
    await this.#codes.send(phone, "shipment_change", number);
    return { tail: phone.slice(-2) };
  }

  async ask(member: Member, number: string, body: OwnChangeBody, meta: RequestMeta): Promise<void> {
    if (!mayAskChange(member, body.kind)) throw forbidden("ليست لديك صلاحية");
    const proof = await this.#prove(member, number, body.code);
    await this.#db.asMember(member, async (tx) => {
      const row = await lockOwn(tx, member, number);
      if (await wasAsked(tx, { askedByMember: member.id }, row, body)) return;
      if (mayEdit(member, row)) {
        throw new AppError(409, "edit_it", "لم نستلمها بعد. عدّلها من صفحتها مباشرة");
      }
      const before = currentValue(body.kind, row);
      assertNew(body.value, before);
      const { way, why } = await this.#wayOf(tx, row, body, proof !== undefined);
      const change = { ...wantedOf(body), requestId: body.requestId, before };
      if (way === "staff") {
        const saved = await this.#writer.record(tx, { member }, row, change);
        await elevated(tx, () =>
          tellSupport(tx, row, saved, {
            why: why ?? "لم يصل الرمز صاحب الحساب",
            actor: null,
            from: member,
          }),
        );
      } else {
        await proof?.(tx);
        const after = await elevated(tx, () => this.#writer.apply(tx, { member }, row, change));
        await this.#writer.record(tx, { member }, row, change, after);
      }
      await log(tx, meta, member, "own_shipment.change_asked", row);
    });
  }

  withdraw(
    member: Member,
    { number, id }: { number: string; id: number },
    meta: RequestMeta,
  ): Promise<void> {
    return this.#db.asMember(member, async (tx) => {
      const row = await lockOwn(tx, member, number);
      const change = (await openChangesOf(tx, row.id)).find((open) => open.id === id);
      if (!change || !mayWithdraw(member, change)) {
        throw new AppError(409, "already_answered", "عُمل بهذا التغيير أو انتهى. اطلب تغييراً جديداً");
      }
      const { kind, status, before } = change;
      if (status !== "asked" && isField(kind)) {
        const old = { kind, value: before, note: "تراجع التاجر عن التغيير" };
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
      const isElsewhere = kind === "address" && namesElsewhere(value, row, await openAreas(tx));
      return situationOf(tx, row, { isOwnerConfirmed, isElsewhere });
    });
    const { way, why } = changeWay(kind, facts);
    if (way === "no") throw new AppError(409, "change_not_allowed", why);
    if (way !== "owner_code") return { way, why };
    if (toStaff) return { way: "staff", why: null };
    throw new AppError(409, "code_needed", why);
  }

  /** يفحص الرمز الآن. ما يُرجعه يستهلكه في معاملة التغيير نفسه */
  async #prove(member: Member, number: string, code: string | undefined) {
    if (code === undefined) return undefined;
    const phone = await this.#db.asMember(member, (tx) => ownerPhoneOf(tx, member));
    await this.#codes.assertRight(phone, "shipment_change", code, number);
    return (tx: Tx) => this.#codes.spend(tx, phone, "shipment_change", code, number);
  }
}

const openAreas = (tx: Tx) =>
  tx
    .select({ id: areas.id, name: areas.name, governorate: areas.governorate })
    .from(areas)
    .where(eq(areas.isActive, true));

const wantedOf = ({ kind, value, reason }: OwnChangeBody) => ({
  asker: "merchant" as const,
  kind,
  value,
  reason,
});

const ownerPhoneOf = async (tx: Tx, { merchantId }: Member): Promise<string> => {
  const [owner] = await elevated(tx, () =>
    tx
      .select({ phone: merchantMembers.phone })
      .from(merchantMembers)
      .where(
        and(
          eq(merchantMembers.merchantId, merchantId),
          eq(merchantMembers.job, "owner"),
          isNull(merchantMembers.stoppedAt),
        ),
      ),
  );
  if (!owner) throw new AppError(409, "no_owner", "حساب المالك متوقف. تواصل معنا");
  return owner.phone;
};

const ownBy = (member: Member, number: string) =>
  and(eq(shipments.number, number), shipmentsOfMember(member));
async function assertSees(tx: Tx, member: Member, number: string): Promise<void> {
  if ((await tx.$count(shipments, ownBy(member, number))) === 0) throw notFound("الشحنة");
}
/** القاعدة لا تقفل للتاجر ما استلمناه، فيُفحص حقه فيها أولاً ثم تُقفل بصلاحية النظام */
async function lockOwn(tx: Tx, member: Member, number: string): Promise<ShipmentRow> {
  await assertSees(tx, member, number);
  return onlyRow(
    await elevated(tx, () =>
      tx.select().from(shipments).where(ownBy(member, number)).for(SHIPMENT_LOCK),
    ),
  );
}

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
