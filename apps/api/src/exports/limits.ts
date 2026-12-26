/** حد اليوم لكل موظف: يُفحص ويُحجز في قفل واحد، فلا يتجاوزه طلبان معاً */
import { can, EXPORT_LIMITS, isoDayOf, type Scope } from "@dahab/shared";
import { and, eq, gte, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { onlyRow, type Tx } from "../db/client.ts";
import { exportFiles } from "../db/schema/index.ts";
import type { Actor } from "../lib/actor.ts";
import { AppError } from "../lib/errors.ts";

export interface Wanted {
  rows: number;
  isCounted: boolean;
  hasPhones: boolean;
}
interface Verdict {
  allowed: boolean;
  /** يصل إلى المدقق */
  isNotable: boolean;
}

export const startOfToday = () => new Date(`${isoDayOf(new Date())}T00:00:00+03:00`);

/** ينتظر طلبات الموظف نفسه حتى تُحفظ. يُستدعى قبل القراءة والحجز */
export const lockUser = (tx: Tx, userId: string) =>
  tx.execute(sql`select pg_advisory_xact_lock(hashtext('export_files'), hashtext(${userId}))`);

/** ما نزّله اليوم أو حُجز له. ما وافق عليه مديره خارج الحد، وما لم يخرج يعود */
export async function usedToday(tx: Tx, userId: string, exceptId = 0) {
  const isHeld = inArray(exportFiles.state, ["done", "preparing", "ready", "expired"]);
  const [used] = await tx
    .select({
      files: sql<number>`(count(*) filter (where ${exportFiles.isCounted}))::int`,
      rows: sql<number>`coalesce(sum(${exportFiles.rows})
        filter (where ${exportFiles.isCounted}), 0)::int`,
      phoneRows: sql<number>`coalesce(sum(${exportFiles.rows})
        filter (where ${exportFiles.hasPhones}), 0)::int`,
    })
    .from(exportFiles)
    .where(
      and(
        eq(exportFiles.userId, userId),
        gte(exportFiles.createdAt, startOfToday()),
        isNull(exportFiles.decidedAt),
        isHeld,
        ne(exportFiles.id, exceptId),
        or(exportFiles.isCounted, exportFiles.hasPhones),
      ),
    );
  return onlyRow(used ? [used] : []);
}

export async function judge(
  tx: Tx,
  actor: Actor,
  { rows, isCounted, hasPhones }: Wanted,
  exceptId?: number,
): Promise<Verdict> {
  const used = await usedToday(tx, actor.id, exceptId);
  const manyRows = used.rows + rows > EXPORT_LIMITS.dayRows;
  if (hasPhones && used.phoneRows + rows > EXPORT_LIMITS.dayPhoneRows) {
    return { allowed: false, isNotable: true };
  }
  // الإدارة العامة بلا حد، ويراها المدقق
  if (!isCounted || actor.scope === "company") {
    return { allowed: true, isNotable: hasPhones || (isCounted && manyRows) };
  }
  const allowed = !manyRows && used.files < EXPORT_LIMITS.dayFiles;
  return { allowed, isNotable: hasPhones || !allowed };
}

/** الملفات الكبيرة تأخذ ذاكرة، فلا يشغل موظف واحد دور غيره */
export async function assertFewPreparing(tx: Tx, userId: string): Promise<void> {
  const [found] = await tx
    .select({ count: sql<number>`count(*)::int` })
    .from(exportFiles)
    .where(and(eq(exportFiles.userId, userId), eq(exportFiles.state, "preparing")));
  if ((found?.count ?? 0) >= EXPORT_LIMITS.preparingFiles) {
    throw new AppError(
      429,
      "exports_preparing",
      "عندك ملفان قيد التجهيز. انتظر أحدهما ثم أعد الطلب",
    );
  }
}

/** يوافق مدير الموظف، وللمدير من فوقه. الهواتف الكاملة للإدارة وحدها */
export function approverScopeOf(actor: Actor, hasPhones: boolean): Scope {
  if (hasPhones || actor.scope === "company") return "company";
  const isManager = can(actor, "exports.approve");
  if (actor.scope === "branch" && !isManager) return "branch";
  if (actor.scope === "region" && isManager) return "company";
  return actor.scope === "region" || actor.branchRegionId !== null ? "region" : "company";
}
