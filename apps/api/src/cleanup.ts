/** مهمة كل ساعة تغلق ما انتهى وقته، وتحذف ما انتهى نفعه حتى لا تكبر هذه الجداول بلا حد */
import { NOTICE_DAYS, SCAN_DAYS } from "@dahab/shared";
import { and, eq, lt, notExists, sql } from "drizzle-orm";
import { type Db, onlyRow } from "./db/client.ts";
import {
  customerLookups,
  deviceRequests,
  exportFiles,
  knownDevices,
  loginThrottle,
  notices,
  phoneCodes,
  processedRequests,
  rateCounters,
  scans,
  sessions,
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

export async function cleanUp(db: Db): Promise<void> {
  await allOf(
    () => expireUnclaimed(db),
    () => followDebts(db),
    () => checkLedgerNightly(db),
    () => deleteOld(db),
  );
}

function deleteOld(db: Db): Promise<void> {
  const before = (days: number) => new Date(Date.now() - days * 86_400_000);
  return db.asSystem(async (tx) => {
    // كل سيرفر يحاول، والقفل يجعل واحداً فقط ينفذها
    const { rows } = await tx.execute<{ mine: boolean }>(
      sql`select pg_try_advisory_xact_lock(hashtext('clean_up')) as mine`,
    );
    if (!onlyRow(rows).mine) return;
    await tx.delete(notices).where(lt(notices.at, before(NOTICE_DAYS)));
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
    await tx.delete(scans).where(lt(scans.at, before(SCAN_DAYS)));
    await deleteOldMemberSessions(tx);
    await deleteOldCarrierSessions(tx);
    await tx.delete(phoneCodes).where(lt(phoneCodes.expiresAt, before(1)));
    await tx
      .update(trackingLinks)
      .set({ lat: null, lng: null, accuracy: null, placedAt: null })
      .where(lt(trackingLinks.placedAt, before(PLACE_DAYS)));
    await tx.delete(processedRequests).where(lt(processedRequests.at, before(30)));
  });
}
