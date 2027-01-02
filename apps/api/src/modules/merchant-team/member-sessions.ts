/** جلسات تطبيق التاجر وأجهزته. تُقرأ مع كل طلب، فيسري الإيقاف وتغيير العمل فوراً */

import { MEMBER_DEVICES, type MemberMe, workSentences } from "@dahab/shared";
import { and, desc, eq, gt, inArray, isNull, lt, sql } from "drizzle-orm";
import { type Db, elevated, onlyRow, type Tx } from "../../db/client.ts";
import {
  merchantDevices,
  merchantMembers,
  merchantPeople,
  merchantSessions,
  stores,
} from "../../db/schema/index.ts";
import type { RequestMeta } from "../../lib/actor.ts";
import { newToken, sha256 } from "../../lib/crypto.ts";
import { notFound } from "../../lib/errors.ts";
import type { Member, SignedMember } from "../../lib/member.ts";
import { countRequest } from "../auth/request-rate.ts";
import { opensBeforePaying } from "../merchants/opening-rule.ts";
import { seesAll } from "../partners/act-for.ts";
import { activePartner } from "../partners/partner-links.ts";
import { IS_INVITED, IS_WORKING, loadMember, placesOf } from "./places.ts";
import { newWriterPass } from "./writer-pass.ts";

/** التطبيق على هاتف صاحبه، والجهاز الجديد يحتاج رمزاً */
export const MEMBER_SESSION_DAYS = 30;

export interface MemberAuth {
  sessionId: string;
  personId: string;
  phone: string;
  /** null حتى يختار التاجر الذي يعمل عنده */
  member: SignedMember | null;
}

export class MemberSessions {
  readonly #db: Db;
  readonly #key: Buffer;

  constructor(db: Db, key: Buffer) {
    this.#db = db;
    this.#key = key;
  }

  resolve(token: string): Promise<MemberAuth | null> {
    return this.#db.asSystem(async (tx) => {
      const [row] = await tx
        .select({ session: merchantSessions, phone: merchantPeople.phone })
        .from(merchantSessions)
        .innerJoin(merchantPeople, eq(merchantPeople.id, merchantSessions.personId))
        .where(
          and(
            eq(merchantSessions.tokenHash, sha256(token)),
            gt(merchantSessions.expiresAt, sql`now()`),
          ),
        );
      if (!row) return null;
      const { session, phone } = row;
      await countRequest(tx, session.personId);
      const member = session.memberId === null ? null : await loadMember(tx, session.memberId);
      if (Date.now() - session.lastSeenAt.getTime() > 60_000) await seen(tx, session.id, member);
      return { sessionId: session.id, personId: session.personId, phone, member };
    });
  }

  me({ personId, phone, member }: MemberAuth): Promise<MemberMe> {
    return this.#db.asSystem(async (tx) => {
      const places = await placesOf(tx, and(eq(merchantMembers.personId, personId), IS_WORKING));
      const invites = await placesOf(tx, and(eq(merchantMembers.phone, phone), IS_INVITED));
      return {
        phone,
        places: places.map(({ endsAt: _, ...place }) => place),
        invites: invites.map((invite) => ({
          ...invite,
          endsAt: invite.endsAt?.toISOString() ?? "",
        })),
        current: member && {
          ...describe(member),
          stores: await storesSeenBy(tx, member),
          allowOpen: await opensBeforePaying(tx, member.merchantId),
          isPartner: seesAll(member) && (await activePartner(tx, member.merchantId)) !== undefined,
          writerPass: newWriterPass(member.id, this.#key),
        },
      };
    });
  }

  choose({ sessionId, personId }: MemberAuth, memberId: number): Promise<void> {
    return this.#db.asSystem(async (tx) => {
      const mine = and(
        eq(merchantMembers.id, memberId),
        eq(merchantMembers.personId, personId),
        IS_WORKING,
      );
      if ((await placesOf(tx, mine)).length === 0) throw notFound("مكان عملك");
      await enter(tx, sessionId, memberId);
    });
  }

  async logout({ sessionId }: MemberAuth): Promise<void> {
    await this.#db.asSystem((tx) =>
      tx.delete(merchantSessions).where(eq(merchantSessions.id, sessionId)),
    );
  }
}

const describe = (member: Member) => ({
  memberId: member.id,
  merchantName: member.merchantName,
  job: member.job,
  fullName: member.fullName,
  merchantId: member.merchantId,
  isMerchantActive: member.isMerchantActive,
  isHeld: member.isHeld,
  powers: [...member.powers],
  allStores: member.allStores,
  onlyOwn: member.onlyOwn,
  governorates: [...member.governorates],
  discountPerShipment: member.discountPerShipment,
  discountPerDay: member.discountPerDay,
  ...workSentences(member),
});

/** المتاجر التي يعمل فيها. من يرى الحساب كله يرى كل متجر، والجديد منها أيضاً */
export const storesSeenBy = (tx: Tx, member: Member): Promise<{ id: number; name: string }[]> =>
  tx
    .select({ id: stores.id, name: stores.name })
    .from(stores)
    .where(
      and(
        eq(stores.merchantId, member.merchantId),
        member.allStores ? undefined : inArray(stores.id, [...member.storeIds]),
      ),
    )
    .orderBy(stores.name);

async function seen(tx: Tx, sessionId: string, member: Member | null): Promise<void> {
  const now = new Date();
  await tx
    .update(merchantSessions)
    .set({ lastSeenAt: now })
    .where(eq(merchantSessions.id, sessionId));
  if (member) {
    await tx
      .update(merchantMembers)
      .set({ lastSeenAt: now })
      .where(eq(merchantMembers.id, member.id));
  }
}

export async function enter(tx: Tx, sessionId: string, memberId: number): Promise<void> {
  await tx.update(merchantSessions).set({ memberId }).where(eq(merchantSessions.id, sessionId));
  await tx
    .update(merchantMembers)
    .set({ lastSeenAt: new Date() })
    .where(eq(merchantMembers.id, memberId));
}

export async function findMemberDevice(
  tx: Tx,
  personId: string,
  token: string | undefined,
): Promise<string | null> {
  if (!token) return null;
  const [row] = await tx
    .update(merchantDevices)
    .set({ lastUsedAt: new Date() })
    .where(
      and(
        eq(merchantDevices.personId, personId),
        eq(merchantDevices.tokenHash, sha256(token)),
        isNull(merchantDevices.pending),
      ),
    )
    .returning({ id: merchantDevices.id });
  return row?.id ?? null;
}

/** جهاز جديد. إذا زاد عن العدد نُسي أقدمها استعمالاً، وانتهت جلسته معه */
export async function addMemberDevice(tx: Tx, personId: string, { userAgent }: RequestMeta) {
  const token = newToken();
  const { id } = onlyRow(
    await tx
      .insert(merchantDevices)
      .values({ personId, tokenHash: sha256(token), userAgent })
      .returning({ id: merchantDevices.id }),
  );
  const extra = await tx
    .select({ id: merchantDevices.id })
    .from(merchantDevices)
    .where(and(eq(merchantDevices.personId, personId), isNull(merchantDevices.pending)))
    .orderBy(desc(merchantDevices.lastUsedAt), desc(merchantDevices.id))
    .offset(MEMBER_DEVICES);
  if (extra.length > 0) {
    await tx.delete(merchantDevices).where(
      inArray(
        merchantDevices.id,
        extra.map((device) => device.id),
      ),
    );
  }
  return { id, token };
}

/** مكان عمل واحد بلا دعوات يُدخل إليه مباشرة */
export async function openMemberSession(
  tx: Tx,
  { id: personId, phone }: { id: string; phone: string },
  deviceId: string,
): Promise<string> {
  const places = await placesOf(tx, and(eq(merchantMembers.personId, personId), IS_WORKING));
  const invites = await placesOf(tx, and(eq(merchantMembers.phone, phone), IS_INVITED));
  const token = newToken();
  const { id } = onlyRow(
    await tx
      .insert(merchantSessions)
      .values({
        personId,
        deviceId,
        tokenHash: sha256(token),
        expiresAt: new Date(Date.now() + MEMBER_SESSION_DAYS * 86_400_000),
      })
      .returning({ id: merchantSessions.id }),
  );
  const [only, another] = places;
  if (only && !another && invites.length === 0) await enter(tx, id, only.memberId);
  return token;
}

/** يخرج من كل أجهزته عند هذا التاجر. جلسته عند تاجر آخر لا تتأثر */
export const endMemberSessions = (tx: Tx, memberId: number) =>
  elevated(tx, () => tx.delete(merchantSessions).where(eq(merchantSessions.memberId, memberId)));

/** ينسى كل أجهزته وجلساته، كما عند اختيار كلمة سر جديدة */
export const forgetDevices = (tx: Tx, personId: string) =>
  tx.delete(merchantDevices).where(eq(merchantDevices.personId, personId));

/** ما انتهى وقته */
export const deleteOldMemberSessions = (tx: Tx) =>
  tx.delete(merchantSessions).where(lt(merchantSessions.expiresAt, sql`now()`));
