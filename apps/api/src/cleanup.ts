/** مهمة كل ساعة تغلق ما انتهى وقته، وتحذف ما انتهى نفعه حتى لا تكبر هذه الجداول بلا حد */
import { MESSAGE_DAYS, NOTICE_DAYS, SCAN_DAYS } from "@dahab/shared";
import { and, asc, eq, gte, isNotNull, isNull, lt, notExists, type SQL, sql } from "drizzle-orm";
import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import { type Db, onlyRow, type Tx } from "./db/client.ts";
import {
  automaticSteps,
  customerLookups,
  deliveryCodes,
  deliveryPlaces,
  deviceRequests,
  exportFiles,
  knownDevices,
  loginThrottle,
  notices,
  phoneCodes,
  phoneMessages,
  processedRequests,
  rateCounters,
  scanSessions,
  scans,
  sessions,
  shipments,
  trackingLinks,
} from "./db/schema/index.ts";
import { allOf } from "./lib/in-turn.ts";
import { DEVICE_DAYS } from "./modules/auth/devices.ts";
import { deleteOldCarrierSessions } from "./modules/carrier-portal/carrier-sessions.ts";
import { followDebts } from "./modules/early-pay/debts.ts";
import { checkLedgerNightly } from "./modules/ledger-checks/nightly.ts";
import { deleteOldMemberSessions } from "./modules/merchant-team/member-sessions.ts";
import { expireUnclaimed } from "./modules/payouts/expiry.ts";

/** يكفي للتحقيق في شكوى زبون، وأطول من نافذة حدود الكشف */
const LOOKUP_DAYS = 90;

/** بعدها يبقى كل تنزيل في سجل التغييرات */
const DOWNLOAD_DAYS = 365;
/** أين يسكن الزبون يخص شحنته هذه، ولا نحتفظ به بعدها */
const PLACE_DAYS = 30;
/** أين سلّم المندوب، وفيه هاتف الزبون: تكفي سنة لشكوى تأخرت ولمعرفة بابه في طلبه القادم */
const DELIVERY_PLACE_DAYS = 365;
/** رمز لم يكتبه أحد. ما كُتب صحيحاً دليل على التسليم، فيبقى */
const UNUSED_CODE_DAYS = 30;
/** ما تم وحده يُعدّ ما دامت شحنته مفتوحة، ثم يبقى في سجلها */
const AUTOMATIC_STEP_DAYS = 180;

const before = (days: number) => new Date(Date.now() - days * 86_400_000);
/** بأرقامها لا بوقتها: ملايين تأتي بالترتيب، فيُقرأ أولها وحده بلا فهرس للوقت */
const olderThan = (table: PgTable, id: PgColumn, at: PgColumn, days: number): SQL =>
  sql`${id} < coalesce((select m.id from ${table} m
    where m.${sql.identifier(at.name)} >= ${before(days).toISOString()} order by m.id limit 1),
    ${Number.MAX_SAFE_INTEGER}::bigint)`;

export async function cleanUp(db: Db): Promise<void> {
  await allOf(
    () => expireUnclaimed(db),
    () => followDebts(db),
    () => checkLedgerNightly(db),
    () => deleteOld(db),
  );
}

function deleteOld(db: Db): Promise<void> {
  return db.asSystem(async (tx) => {
    // كل سيرفر يحاول، والقفل يجعل واحداً فقط ينفذها
    const { rows } = await tx.execute<{ mine: boolean }>(
      sql`select pg_try_advisory_xact_lock(hashtext('clean_up')) as mine`,
    );
    if (!onlyRow(rows).mine) return;
    await tx.delete(notices).where(lt(notices.at, before(NOTICE_DAYS)));
    await tx
      .delete(phoneMessages)
      .where(olderThan(phoneMessages, phoneMessages.id, phoneMessages.createdAt, MESSAGE_DAYS));
    await tx.delete(rateCounters).where(lt(rateCounters.since, before(1)));
    await tx.delete(loginThrottle).where(lt(loginThrottle.lastAt, before(1)));
    await tx.delete(sessions).where(lt(sessions.expiresAt, before(30)));
    await tx.delete(knownDevices).where(lt(knownDevices.lastUsedAt, before(DEVICE_DAYS)));
    await tx
      .delete(deviceRequests)
      .where(
        and(
          lt(deviceRequests.askedAt, before(DEVICE_DAYS)),
          notExists(
            tx.select().from(sessions).where(eq(sessions.deviceRequestId, deviceRequests.id)),
          ),
        ),
      );
    await tx.delete(customerLookups).where(lt(customerLookups.at, before(LOOKUP_DAYS)));
    await tx.delete(exportFiles).where(lt(exportFiles.createdAt, before(DOWNLOAD_DAYS)));
    await deleteOldMemberSessions(tx);
    await deleteOldCarrierSessions(tx);
    await tx.delete(phoneCodes).where(lt(phoneCodes.expiresAt, before(1)));
    await tx.delete(processedRequests).where(lt(processedRequests.at, before(30)));
    await deleteOldPlaces(tx);
    await deleteOldWork(tx);
  });
}

async function deleteOldPlaces(tx: Tx): Promise<void> {
  const isOld = lt(trackingLinks.placedAt, before(PLACE_DAYS));
  await tx.delete(trackingLinks).where(and(isOld, eq(trackingLinks.wrongTries, 0)));
  // من أخطأ في آخر هاتفه لا تبدأ محاولاته من جديد
  await tx
    .update(trackingLinks)
    .set({ lat: null, lng: null, accuracy: null, placedAt: null })
    .where(isOld);
  // أرقام الشحنات بترتيب أيامها، فتُعرف القديمة بلا فهرس لوقت التسليم
  const oldest = tx
    .select({ id: shipments.id })
    .from(shipments)
    .where(gte(shipments.createdAt, before(DELIVERY_PLACE_DAYS)))
    .orderBy(asc(shipments.createdAt))
    .limit(1);
  await tx
    .delete(deliveryPlaces)
    .where(
      and(
        lt(deliveryPlaces.at, before(DELIVERY_PLACE_DAYS)),
        sql`${deliveryPlaces.shipmentId} < coalesce((${oldest}), ${Number.MAX_SAFE_INTEGER}::bigint)`,
      ),
    );
}

/** ما كُتب ليُنفَّذ، ولا يُسأل عنه بعد أن نُفّذ */
async function deleteOldWork(tx: Tx): Promise<void> {
  await tx.delete(scans).where(lt(scans.at, before(SCAN_DAYS)));
  await tx
    .delete(scanSessions)
    .where(
      and(
        olderThan(scanSessions, scanSessions.id, scanSessions.openedAt, SCAN_DAYS),
        notExists(tx.select().from(scans).where(eq(scans.sessionId, scanSessions.id))),
      ),
    );
  await tx
    .delete(deliveryCodes)
    .where(
      and(isNull(deliveryCodes.usedAt), lt(deliveryCodes.expiresAt, before(UNUSED_CODE_DAYS))),
    );
  await tx
    .delete(automaticSteps)
    .where(
      and(
        isNotNull(automaticSteps.closedAt),
        olderThan(automaticSteps, automaticSteps.id, automaticSteps.createdAt, AUTOMATIC_STEP_DAYS),
      ),
    );
}
