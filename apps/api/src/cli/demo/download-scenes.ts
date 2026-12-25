/** محاسب وصل حد التنزيل اليوم وينتظر مديره، وتنزيل قبله في السجل */

import type { Db } from "../../db/client.ts";
import { exportFiles } from "../../db/schema/index.ts";
import { approverScopeOf } from "../../exports/limits.ts";
import { actorFrom } from "./actors.ts";
import type { DemoCompany } from "./company.ts";

export async function addDownloadScenes(db: Db, { people }: DemoCompany): Promise<void> {
  const cashier = actorFrom(people.najafCashier);
  const file = {
    userId: cashier.id,
    userName: cashier.fullName,
    branchId: cashier.branchId,
    name: "shipments",
    format: "xlsx" as const,
    title: "الشحنات",
    isCounted: true,
    hasPhones: false,
    approverScope: approverScopeOf(cashier, false),
  };
  await db.asSystem((tx) =>
    tx.insert(exportFiles).values([
      { ...file, query: {}, filters: "بلا فلاتر", state: "done", rows: 19_900 },
      {
        ...file,
        query: { status: "delivered" },
        filters: "الحالة: سُلّمت",
        state: "asked",
        askedAt: new Date(),
        rows: 340,
        isNotable: true,
      },
    ]),
  );
}
