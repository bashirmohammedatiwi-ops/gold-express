/** كل ساعة: طلب لم يجبه أحد، وملف انتهت مدته فيُحذف */
import { EXPORT_LIMITS } from "@dahab/shared";
import { and, eq, inArray, lt, sql } from "drizzle-orm";
import type { Db } from "../db/client.ts";
import { exportFiles } from "../db/schema/index.ts";
import type { FileStore } from "../lib/file-store.ts";

export async function expireFiles(db: Db, store: FileStore): Promise<void> {
  const expired = await db.asSystem(async (tx) => {
    const since = sql`coalesce(${exportFiles.askedAt}, ${exportFiles.createdAt})`;
    await tx
      .update(exportFiles)
      .set({ state: "expired" })
      .where(
        and(
          inArray(exportFiles.state, ["over_limit", "asked"]),
          sql`${since} < now() - make_interval(hours => ${EXPORT_LIMITS.approvalHours})`,
        ),
      );
    return tx
      .update(exportFiles)
      .set({ state: "expired" })
      .where(and(eq(exportFiles.state, "ready"), lt(exportFiles.expiresAt, sql`now()`)))
      .returning({ storedAs: exportFiles.storedAs });
  });
  for (const { storedAs } of expired) if (storedAs) await store.remove(storedAs);
}
