/** المناطق التي نوصل إليها، للاختيار منها أو لمعرفة منطقة كُتبت نصاً */
import { eq } from "drizzle-orm";
import type { Tx } from "../../db/client.ts";
import { areas } from "../../db/schema/index.ts";

export const openAreas = (tx: Tx) =>
  tx
    .select({ id: areas.id, name: areas.name, governorate: areas.governorate })
    .from(areas)
    .where(eq(areas.isActive, true))
    .orderBy(areas.governorate, areas.name);
export type OpenArea = Awaited<ReturnType<typeof openAreas>>[number];
