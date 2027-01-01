/** ما يحتاج إنساناً الآن. كل رمز وما تفعله له في docs/deployment.md */
import { statfs } from "node:fs/promises";
import { desc, sql } from "drizzle-orm";
import type { Config } from "../../config.ts";
import { type Db, onlyRow, type Tx } from "../../db/client.ts";
import { ledgerChecks, systemSigns } from "../../db/schema/index.ts";
import type { SignKey } from "../../lib/signs.ts";

export const ALARMS = [
  "background_stopped",
  "tasks_failing",
  "ledger_wrong",
  "ledger_unchecked",
  "backup_late",
  "restore_untested",
  "archive_stopped",
  "disk_low",
  "log_partitions_ending",
  "messages_failing",
  "messages_credit_low",
] as const;
export type Alarm = (typeof ALARMS)[number];

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export const LIMITS = {
  /** يكتب كل دقيقة */
  silent: 5 * MINUTE,
  /** عطل عابر يصلح نفسه قبلها */
  failing: 20 * MINUTE,
  /** نسخة كل ليلة، ووقت لتنتهي */
  backup: 27 * HOUR,
  /** كل شهر */
  restore: 35 * DAY,
  /** سجل التغييرات يُنسخ كل دقيقة */
  archive: 15 * MINUTE,
  /** ليلة فاتت كاملة */
  ledger: 2 * DAY,
  /** وقت كافٍ لتشغيل الترحيل قبل أن تنتهي أقسام السجلات */
  partitionMonths: 3,
  freeShare: 0.15,
  /** فرق معتاد بين ساعتي السيرفر والقاعدة */
  clock: 5 * MINUTE,
};

type Settings = Pick<Config, "TRAINING" | "PHOTOS_DIR">;

/** نسخة التدريب تُعاد كل ليلة، فلا نسخ احتياطي لها يُنتظر */
export async function alarmsNow(
  db: Db,
  { TRAINING, PHOTOS_DIR }: Settings,
  now = new Date(),
): Promise<Alarm[]> {
  const found = await db.asSystem(async (tx) => [
    ...(await fromSigns(tx, now, TRAINING)),
    ...(await fromLedger(tx, now)),
    ...(await fromArchive(tx, now)),
  ]);
  if ((await db.partitionMonthsLeft()) < LIMITS.partitionMonths)
    found.push("log_partitions_ending");
  if (await isDiskLow(PHOTOS_DIR)) found.push("disk_low");
  return ALARMS.filter((alarm) => found.includes(alarm));
}

async function fromSigns(tx: Tx, now: Date, isTraining: boolean): Promise<Alarm[]> {
  const rows = await tx.select().from(systemSigns);
  const signs = new Map(rows.map((row) => [row.key, row]));
  // وقت لم يأتِ بعد كُتب وساعة الخادم متقدمة. لو صدّقناه لسكت التنبيه حتى يأتي
  const isOlder = (at: Date | null | undefined, ms: number) => {
    const age = at ? now.getTime() - at.getTime() : Number.POSITIVE_INFINITY;
    return age > ms || age < -LIMITS.clock;
  };
  const isSilent = (key: SignKey, ms: number) => isOlder(signs.get(key)?.okAt, ms);
  const isFailing = (key: SignKey, ms: number) => {
    const since = signs.get(key)?.failingSince;
    return since ? isOlder(since, ms) : false;
  };
  const found: Alarm[] = [];
  if (isSilent("background", LIMITS.silent)) found.push("background_stopped");
  if (isFailing("tasks", LIMITS.failing)) found.push("tasks_failing");
  if (isFailing("messages", LIMITS.failing)) found.push("messages_failing");
  if (isFailing("messages_credit", 0)) found.push("messages_credit_low");
  if (!isTraining && isSilent("backup", LIMITS.backup)) found.push("backup_late");
  if (!isTraining && isSilent("restore_test", LIMITS.restore)) found.push("restore_untested");
  return found;
}

async function fromLedger(tx: Tx, now: Date): Promise<Alarm[]> {
  const [last] = await tx.select().from(ledgerChecks).orderBy(desc(ledgerChecks.day)).limit(1);
  // قاعدة جديدة لم تمر عليها ليلة بعد
  if (!last) return [];
  if (last.failures > 0) return ["ledger_wrong"];
  const isOld = now.getTime() - last.finishedAt.getTime() > LIMITS.ledger;
  return isOld ? ["ledger_unchecked"] : [];
}

/** يعمل فقط حيث شُغّل الأرشيف. بدونه ينبه backup_late */
async function fromArchive(tx: Tx, now: Date): Promise<Alarm[]> {
  const { is_on, last, started } = await archiveSign(tx);
  if (!is_on) return [];
  // القاعدة تنسى آخر إرسال إذا سقطت أو استُرجعت، فنعدّ من إقلاعها ولا ننبه بعد كل سقوط
  const isLate = now.getTime() - (last ?? started).getTime() > LIMITS.archive;
  return isLate ? ["archive_stopped"] : [];
}

/** من إحصاءات الأرشيف نقرأ الأوقات فقط، دون أسماء الملفات. */
export async function archiveSign(tx: Tx) {
  type Time = string | Date | null;
  const { rows } = await tx.execute<{
    is_on: boolean;
    last: Time;
    failed: Time;
    started: string | Date;
  }>(sql`
    select current_setting('archive_mode') <> 'off' as is_on,
      last_archived_time as last, last_failed_time as failed,
      pg_postmaster_start_time() as started from pg_stat_archiver`);
  const { is_on, last, failed, started } = onlyRow(rows);
  return {
    is_on,
    last: last === null ? null : new Date(last),
    failed: failed === null ? null : new Date(failed),
    started: new Date(started),
  };
}

/** القرص الذي عليه مجلدنا. على خادم واحد هو قرص القاعدة نفسه */
async function isDiskLow(folder: string): Promise<boolean> {
  const disk = await statfs(folder).catch(() => statfs("."));
  return disk.bavail / disk.blocks < LIMITS.freeShare;
}
