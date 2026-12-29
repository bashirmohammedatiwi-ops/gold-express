/** تجار الشريك: يفتح حساباتهم أو يطلب ضمهم، ثم يعمل باسمهم */
import {
  type apiMerchantBody,
  type apiMerchantsQuery,
  type Governorate,
  PARTNER_LIMITS,
} from "@dahab/shared";
import { and, asc, desc, eq, gt, inArray, isNull, type SQL, sql } from "drizzle-orm";
import type { z } from "zod";
import { type Db, onlyRow, type Tx } from "../../db/client.ts";
import {
  areas,
  merchantKeys,
  merchantMembers,
  merchants,
  partnerLinks,
  partners,
  stores,
} from "../../db/schema/index.ts";
import type { RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { newToken, sha256 } from "../../lib/crypto.ts";
import { AppError } from "../../lib/errors.ts";
import type { Member } from "../../lib/member.ts";
import { openAreas } from "../areas/open-areas.ts";
import { findArea } from "../areas/written-area.ts";
import { openOwnerAccount } from "../merchant-team/owner-account.ts";
import { askOnClash, assertPhoneFree, claimClash } from "../merchant-team/phone-clash.ts";
import type { LinkRow as Link } from "./link-end.ts";

type Input = z.output<typeof apiMerchantBody>;
type PartnerRow = typeof partners.$inferSelect;

export async function activePartner(tx: Tx, merchantId: number): Promise<PartnerRow | undefined> {
  const isIt = and(eq(partners.merchantId, merchantId), isNull(partners.stoppedAt));
  const [partner] = await tx.select().from(partners).where(isIt);
  return partner;
}

async function partnerOf(tx: Tx, { merchantId }: Member): Promise<PartnerRow> {
  const partner = await activePartner(tx, merchantId);
  if (!partner) throw new AppError(403, "not_a_partner", "هذا الحساب ليس حساب شريك");
  return partner;
}

const PAGE = 50;

export class PartnerLinks {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  list(member: Member, { cursor, reference }: z.output<typeof apiMerchantsQuery>) {
    return this.#db.asSystem(async (tx) => {
      const { merchantId } = await partnerOf(tx, member);
      const rows = await tx
        .select()
        .from(partnerLinks)
        .where(
          and(
            eq(partnerLinks.partnerId, merchantId),
            cursor === undefined ? undefined : gt(partnerLinks.id, cursor),
            reference === undefined ? undefined : eq(partnerLinks.reference, reference),
          ),
        )
        .orderBy(asc(partnerLinks.id))
        .limit(PAGE + 1);
      const items = rows.slice(0, PAGE);
      return { items, next: rows.length > PAGE ? (items.at(-1)?.id ?? null) : null };
    });
  }

  /** التاجر الجديد يعمل فوراً. ومن له حساب عندنا ينتظر جواب صاحبه */
  add(member: Member, input: Input, meta: RequestMeta) {
    const run = async (tx: Tx) => {
      const partner = await partnerOf(tx, member);
      // طلبان لشريك واحد في لحظة: الثاني يرى ما كتبه الأول
      await tx.select().from(partners).where(isPartner(partner)).for("update");
      const isSame = eq(partnerLinks.reference, input.reference);
      const before = await latestLink(tx, partner, and(isSame, IS_LINKED));
      if (before) return { isNew: false, link: before };
      // شريكان يضيفان الرقم نفسه في لحظة: الثاني يجد حساباً ويطلب الانضمام
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtext('phone'), hashtext(${input.phone}))`,
      );
      const [known] = await tx
        .select({ id: merchants.id, branchId: merchants.branchId })
        .from(merchants)
        .where(eq(merchants.phone, input.phone));
      const last = known && (await latestLink(tx, partner, eq(partnerLinks.merchantId, known.id)));
      if (last && isTooSoon(last)) {
        if (last.reference === input.reference) return { isNew: false, link: last };
        throw askedLately();
      }
      const link = known
        ? await askToJoin(tx, partner, known.id, input)
        : await this.#open(tx, partner, member, input);
      await writeAudit(tx, meta, {
        ...{ actor: null, member, merchantId: link.merchantId },
        branchId: known?.branchId ?? member.branchId,
        action: known ? "partner.asked" : "partner.merchant_added",
        entity: { id: link.merchantId, label: input.name },
        after: { partner: member.merchantName, reference: input.reference },
      });
      return { isNew: true, link };
    };
    return askOnClash(this.#db, () => this.#db.asSystem(run));
  }

  async #open(tx: Tx, partner: PartnerRow, member: Member, input: Input): Promise<Link> {
    const { name, phone, address } = input;
    const near = await branchNear(tx, member, input);
    // مال الشريك يخرج من صندوق واحد هو صندوق فرعه، والاستلام من الفرع القريب
    const branchId = partner.pays === "partner" ? member.branchId : near;
    const asked = { merchantId: null, branchId, askedByName: member.merchantName };
    await assertPhoneFree(tx, "merchant", { phone, fullName: name, ...asked });
    const { id } = onlyRow(
      await tx
        .insert(merchants)
        .values({
          ...{ name, phone, branchId, address, goodsType: input.goods_type },
          partnerId: partner.merchantId,
          payeeId: partner.pays === "partner" ? partner.merchantId : null,
        })
        .returning({ id: merchants.id }),
    );
    await openOwnerAccount(tx, { id, name, phone });
    await claimClash(tx, phone, id);
    await tx.insert(stores).values({ merchantId: id, name, branchId: near, address });
    const keyId = await giveKey(tx, member, id);
    return onlyRow(
      await tx
        .insert(partnerLinks)
        .values({
          ...{ partnerId: partner.merchantId, merchantId: id, keyId },
          ...{ reference: input.reference, name, status: "active", ...startedNow() },
        })
        .returning(),
    );
  }
}

/** من هذه اللحظة هو من تجاره */
export const startedNow = () => {
  const at = new Date();
  return { decidedAt: at, activeFrom: at };
};

const isPartner = ({ merchantId }: PartnerRow) => eq(partners.merchantId, merchantId);

const IS_LINKED = inArray(partnerLinks.status, ["waiting", "active"]);
async function latestLink(tx: Tx, partner: PartnerRow, which: SQL | undefined) {
  const [link] = await tx
    .select()
    .from(partnerLinks)
    .where(and(eq(partnerLinks.partnerId, partner.merchantId), which))
    .orderBy(desc(partnerLinks.id))
    .limit(1);
  return link;
}

/** رفض أو خرج قبل أيام. يُحسب على حسابه، فلا يُسأل ثانية برقم آخر عند الشريك */
const isTooSoon = ({ status, decidedAt }: Link): boolean =>
  (status === "refused" || status === "ended") &&
  decidedAt !== null &&
  Date.now() - decidedAt.getTime() < PARTNER_LIMITS.askAgainDays * 86_400_000;
const askedLately = () =>
  new AppError(409, "merchant_said_no", "رفض صاحبه أو خرج قبل أيام", { phone: "رفض أو خرج" });

async function askToJoin(tx: Tx, partner: PartnerRow, merchantId: number, input: Input) {
  const partnerId = partner.merchantId;
  if (merchantId === partnerId) throw linked();
  const isHis = eq(partnerLinks.partnerId, partnerId);
  const waiting = await tx.$count(partnerLinks, and(isHis, eq(partnerLinks.status, "waiting")));
  if (waiting >= PARTNER_LIMITS.waiting) {
    throw new AppError(429, "daily_limit", "طلبات انضمام كثيرة لم يُجب عنها");
  }
  const [link] = await tx
    .insert(partnerLinks)
    .values({
      ...{ partnerId, merchantId, status: "waiting" },
      ...{ reference: input.reference, name: input.name },
    })
    .onConflictDoNothing()
    .returning();
  if (!link) throw linked();
  return link;
}
const linked = () =>
  new AppError(409, "merchant_linked", "هذا التاجر مضاف برقم آخر", { phone: "مضاف برقم آخر" });

/** صفه في فريق التاجر، وبه تعزله القاعدة كموظف. لا سر له: الشريك يدخل بمفتاحه هو */
export async function giveKey(
  tx: Tx,
  { merchantId: partnerId, merchantName }: Pick<Member, "merchantId" | "merchantName">,
  merchantId: number,
): Promise<number> {
  const { id } = onlyRow(
    await tx
      .insert(merchantMembers)
      .values({
        ...{ merchantId, job: "store_manager", fullName: `شريك: ${merchantName}` },
        ...{ powers: ["fee.read", "claims.open", "money.use"], allStores: true },
        ...{ discountPerShipment: 0, discountPerDay: 0 },
      })
      .returning({ id: merchantMembers.id }),
  );
  await tx.insert(merchantKeys).values({
    ...{ memberId: id, merchantId, partnerId, name: merchantName },
    ...{ mode: "live", work: "store", keyHash: sha256(newToken()), tail: "", addresses: [] },
  });
  return id;
}

/** الفرع الذي يوصل إلى منطقته. وإن لم نعرفها فمركز محافظته، ثم فرع الشريك */
async function branchNear(tx: Tx, { branchId }: Member, place: Input): Promise<number> {
  const written = { ...place, address: place.address ?? "" };
  const { areaId } = findArea(written, await openAreas(tx), () => undefined);
  const isThere = and(
    eq(areas.governorate, place.province as Governorate),
    eq(areas.isActive, true),
  );
  const [near] = await tx
    .select({ branchId: areas.branchId })
    .from(areas)
    .where(areaId === null ? isThere : eq(areas.id, areaId))
    .orderBy(desc(areas.isCenter), asc(areas.id))
    .limit(1);
  return near?.branchId ?? branchId;
}
