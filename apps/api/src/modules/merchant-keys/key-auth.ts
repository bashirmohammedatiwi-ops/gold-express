/** من صاحب المفتاح الذي وصل مع الطلب؟ يُقرأ مع كل طلب، فيسري الإيقاف فوراً */
import { BlockList, isIPv6 } from "node:net";
import { KEY_REQUESTS_PER_MINUTE, type KeyMode } from "@dahab/shared";
import { and, eq, gt, isNull, or, type SQL, sql } from "drizzle-orm";
import type { Db, Tx } from "../../db/client.ts";
import {
  keyIntakes,
  merchantKeys,
  merchantMembers,
  merchants,
  partners,
} from "../../db/schema/index.ts";
import { newToken, sha256 } from "../../lib/crypto.ts";
import { AppError } from "../../lib/errors.ts";
import type { Member } from "../../lib/member.ts";
import { countRequest } from "../auth/request-rate.ts";
import { ownerOf } from "../merchant-team/owner-account.ts";
import { memberFrom } from "../merchant-team/places.ts";

export interface KeyAuth {
  mode: KeyMode;
  /** المفتاح الذي وصل. member غيره إذا عمل الشريك باسم أحد تجاره */
  keyId: number;
  /** صاحبه، ولو عمل باسم أحد تجاره */
  accountId: number;
  member: Member;
}

/** نوعه مكتوب فيه، فيعرف المبرمج ما نسخه، وتكشفه أدوات فحص الأسرار إذا نُشر */
export const newSecret = (mode: KeyMode): string => `dahab_${mode}_${newToken()}`;
const SECRET = /^dahab_(test|live)_[\w-]{43}$/;

const badKey = () => new AppError(401, "bad_key", "مفتاح الربط غير صحيح أو أُوقف");

export function keyOwner(db: Db, secret: string | undefined, ip: string): Promise<KeyAuth> {
  if (!secret || !SECRET.test(secret)) throw badKey();
  const hash = sha256(secret);
  const isOld = and(eq(merchantKeys.oldHash, hash), gt(merchantKeys.oldEndsAt, sql`now()`));
  return authOf(db, or(eq(merchantKeys.keyHash, hash), isOld), ip);
}

/** من صاحب رابط الاستقبال؟ له حدود مفتاحه وإيقافه */
export function intakeOwner(db: Db, token: string, ip: string): Promise<KeyAuth> {
  const isIt = eq(keyIntakes.tokenHash, sha256(token));
  const hisKey = sql`(select ${keyIntakes.keyId} from ${keyIntakes} where ${isIt})`;
  return authOf(db, eq(merchantKeys.memberId, hisKey), ip);
}

const authOf = (db: Db, isHis: SQL | undefined, ip: string): Promise<KeyAuth> =>
  db.asSystem(async (tx) => {
    const [row] = await tx
      .select({
        ...{ key: merchantKeys, member: merchantMembers, merchant: merchants },
        most: partners.requestsPerMinute,
      })
      .from(merchantKeys)
      .innerJoin(merchantMembers, eq(merchantMembers.id, merchantKeys.memberId))
      .innerJoin(merchants, eq(merchants.id, merchantKeys.merchantId))
      .leftJoin(
        partners,
        and(eq(partners.merchantId, merchantKeys.merchantId), isNull(partners.stoppedAt)),
      )
      .where(and(isHis, isNull(merchantMembers.stoppedAt)));
    if (!row) throw badKey();
    const { key, merchant } = row;
    if (!comesFrom(ip, key.addresses)) {
      throw new AppError(403, "address_not_allowed", "هذا المفتاح لا يعمل من هذا السيرفر");
    }
    if (key.pausedAt) {
      throw new AppError(403, "key_paused", "توقف المفتاح مؤقتاً لاستعمال غريب. يعيده صاحب الحساب");
    }
    await countRequest(tx, counterOf(merchant.id), row.most ?? KEY_REQUESTS_PER_MINUTE);
    await seen(tx, key);
    const { phone } = await ownerOf(tx, merchant.id);
    const member = await memberFrom(tx, row, phone);
    return { mode: key.mode, keyId: key.memberId, accountId: merchant.id, member };
  });

/** عدّاد الحساب كله، فلا يتضاعف الحد بكثرة المفاتيح. جدول العدّادات مفتاحه uuid */
const counterOf = (merchantId: number): string =>
  `00000000-0000-0000-0000-${String(merchantId).padStart(12, "0")}`;

async function seen(tx: Tx, { memberId, lastUsedAt }: typeof merchantKeys.$inferSelect) {
  if (lastUsedAt && Date.now() - lastUsedAt.getTime() < 60_000) return;
  await tx
    .update(merchantKeys)
    .set({ lastUsedAt: new Date() })
    .where(eq(merchantKeys.memberId, memberId));
}

/** القائمة الفارغة تقبل كل سيرفر */
export function comesFrom(ip: string, addresses: readonly string[]): boolean {
  if (addresses.length === 0) return true;
  const list = new BlockList();
  for (const one of addresses) {
    const [address = "", prefix] = one.split("/");
    const family = isIPv6(address) ? "ipv6" : "ipv4";
    if (prefix === undefined) list.addAddress(address, family);
    else list.addSubnet(address, Number(prefix), family);
  }
  // سيرفر يستمع بالنوعين يكتب عنوان IPv4 داخل IPv6
  const plain = ip.replace(/^::ffff:(?=\d+\.)/i, "");
  return list.check(plain, isIPv6(plain) ? "ipv6" : "ipv4");
}
