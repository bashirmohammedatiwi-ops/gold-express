/**
 * رقم موظف عندنا لا يدخل فريق تاجر، ورقم في فريق تاجر لا يصير موظفاً عندنا، حتى تقرر الإدارة العامة.
 * كل إضافة تمر من هنا قبل حفظها، من الجهتين. السماح لتاجر لا يفتح الرقم لغيره.
 */
import type { PhoneClash } from "@dahab/shared";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { type Db, elevated, type Tx } from "../../db/client.ts";
import {
  branches,
  carrierUsers,
  merchantMembers,
  merchants,
  phoneClashes,
  users,
} from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { NO_REQUEST, writeAudit } from "../../lib/audit.ts";
import { AppError, invalidField, notFound } from "../../lib/errors.ts";
import { branchNameOf } from "../../lib/scope.ts";

type Side = PhoneClash["side"];
interface Wanted {
  phone: string;
  fullName: string;
  /** أين طُلبت الإضافة */
  merchantId: number | null;
  branchId: number | null;
  askedByName: string;
}

/** التاجر لا يعرف السبب، فلا نخبره من يعمل عندنا */
const MESSAGES: Record<Side, string> = {
  merchant: "لا يمكن إضافة هذا الرقم، تواصل معنا",
  staff: "هذا الرقم في فريق تاجر أو شركة توصيل. وصل الطلب إلى الإدارة العامة لتقرر",
};

/** خطأ يُحفظ طلبه بعد أن تُلغى معاملة الإضافة */
class PhoneTaken extends AppError {
  readonly side: Side;
  readonly wanted: Wanted;

  constructor(side: Side, wanted: Wanted) {
    super(409, "phone_clash", MESSAGES[side], { phone: MESSAGES[side] });
    this.side = side;
    this.wanted = wanted;
  }
}

const isInTeam = (phone: string) =>
  and(eq(merchantMembers.phone, phone), isNull(merchantMembers.stoppedAt));

const isInPortal = (phone: string) =>
  and(eq(carrierUsers.phone, phone), isNull(carrierUsers.stoppedAt));

/** null لتاجر جديد لم يُحفظ بعد */
const isAskedBy = (merchantId: number | null) =>
  merchantId === null ? isNull(phoneClashes.merchantId) : eq(phoneClashes.merchantId, merchantId);

/** فُتح حساب التاجر الجديد، فالسماح له وحده ولا ينفع تاجراً جديداً بعده */
export const claimClash = (tx: Tx, phone: string, merchantId: number): Promise<unknown> =>
  elevated(tx, () =>
    tx
      .update(phoneClashes)
      .set({ merchantId })
      .where(
        and(eq(phoneClashes.phone, phone), eq(phoneClashes.side, "merchant"), isAskedBy(null)),
      ),
  );

/** داخل معاملة الإضافة. ما سمحت به الإدارة يمر */
export const assertPhoneFree = (tx: Tx, side: Side, wanted: Wanted): Promise<void> =>
  elevated(tx, async () => {
    const { phone } = wanted;
    // إضافتان في لحظة واحدة، عندنا وعند تاجر: الثانية تنتظر الأولى ثم تراها
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('phone'), hashtext(${phone}))`);
    const isTaken =
      side === "merchant"
        ? (await tx.$count(users, eq(users.phone, phone))) > 0
        : (await tx.$count(merchantMembers, isInTeam(phone))) > 0 ||
          (await tx.$count(carrierUsers, isInPortal(phone))) > 0;
    if (!isTaken) return;
    const [asked] = await tx
      .select({ isAllowed: phoneClashes.isAllowed })
      .from(phoneClashes)
      .where(
        and(
          eq(phoneClashes.phone, phone),
          eq(phoneClashes.side, side),
          side === "merchant" ? isAskedBy(wanted.merchantId) : undefined,
        ),
      );
    if (asked?.isAllowed) return;
    throw new PhoneTaken(side, wanted);
  });

/** يلف كل إضافة تفحص الرقم: إذا رُفضت سُجل طلبها للإدارة مرة واحدة */
export async function askOnClash<T>(db: Db, run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof PhoneTaken) await ask(db, error);
    throw error;
  }
}

const ask = (db: Db, { side, wanted }: PhoneTaken): Promise<void> =>
  db.asSystem(async (tx) => {
    const [asked] = await tx
      .insert(phoneClashes)
      .values({
        ...{ side, ...wanted },
        // موظف فرع يُفتح الآن: أُلغي فتحه مع رفض الرقم، فلا فرع يشير إليه الطلب
        branchId: sql`(select id from ${branches} where id = ${wanted.branchId})`,
      })
      .onConflictDoNothing()
      .returning();
    if (!asked) return;
    await writeAudit(tx, NO_REQUEST, {
      actor: null,
      isPrivate: true,
      action: "phone_clash.asked",
      entity: { id: asked.id, label: asked.fullName },
      after: { phone: asked.phone, place: side === "staff" ? "موظف عندنا" : "فريق تاجر" },
    });
  });

const waitingFirst = [sql`${phoneClashes.isAllowed} is null desc`, desc(phoneClashes.id)];
const MOST_SHOWN = 200;

export const listClashes = (db: Db, actor: Actor, limit = MOST_SHOWN): Promise<PhoneClash[]> =>
  db.asActor(actor, async (tx) => {
    const rows = await tx
      .select({
        clash: phoneClashes,
        merchantName: merchants.name,
        branchName: branchNameOf(phoneClashes.branchId).mapWith(String),
      })
      .from(phoneClashes)
      .leftJoin(merchants, eq(merchants.id, phoneClashes.merchantId))
      .orderBy(...waitingFirst)
      .limit(limit);
    return rows.map(({ clash, merchantName, branchName }) => ({
      ...clash,
      merchantName,
      branchName: clash.branchId === null ? null : branchName,
      askedAt: clash.askedAt.toISOString(),
    }));
  });

const decisionText = (isAllowed: boolean) => (isAllowed ? "مسموح" : "مرفوض");

/** ومن طلب الإضافة يعيدها بعد السماح. القرار يتغير إذا تغير الحال، ولا يُخرج من أُضيف */
export const decideClash = (
  db: Db,
  actor: Actor,
  id: number,
  { approve, note }: { approve: boolean; note: string | null },
  meta: RequestMeta,
): Promise<void> =>
  db.asActor(actor, async (tx) => {
    if (!approve && note === null) throw invalidField("note", "اكتب سبب الرفض");
    const [before] = await tx
      .select({ isAllowed: phoneClashes.isAllowed, note: phoneClashes.note })
      .from(phoneClashes)
      .where(eq(phoneClashes.id, id))
      .for("update");
    if (!before) throw notFound("الطلب");
    const [decided] = await tx
      .update(phoneClashes)
      .set({
        isAllowed: approve,
        note,
        decidedBy: actor.id,
        decidedByName: actor.fullName,
        decidedAt: new Date(),
      })
      .where(eq(phoneClashes.id, id))
      .returning();
    if (!decided) return;
    await writeAudit(tx, meta, {
      actor,
      action: "phone_clash.decided",
      entity: { id, label: decided.fullName },
      ...(before.isAllowed !== null && {
        before: { decision: decisionText(before.isAllowed), note: before.note },
      }),
      after: { phone: decided.phone, decision: decisionText(approve), note },
    });
  });
