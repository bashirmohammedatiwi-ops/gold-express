/** المناطق: ما نوصل إليه الآن يختار منه التاجر، وكلها لمعرفة منطقة كُتبت نصاً */
import type { Governorate } from "@dahab/shared";
import { and, asc, eq, sql } from "drizzle-orm";
import type { Tx } from "../../db/client.ts";
import { areas } from "../../db/schema/index.ts";

/**
 * يستقبل فرعها شحنة جديدة، أو توصل إلى محافظتها شركة تعمل معنا. غير ذلك لا نوصل إليها الآن.
 * من يسأل قد لا يرى الفرع ولا الشركة، فالدالة تقرؤهما عنه.
 */
export const isServed = sql<boolean>`is_area_served(${areas}.branch_id, ${areas}.governorate)`;

/** يُسأل عن كل منطقة هل نوصل إليها، فمن يكتب شحنة واحدة يسأل عن محافظته وحدها */
export const knownAreas = (tx: Tx, province?: Governorate) =>
  tx
    .select({ id: areas.id, name: areas.name, governorate: areas.governorate, isServed })
    .from(areas)
    .where(and(eq(areas.isActive, true), province && eq(areas.governorate, province)))
    .orderBy(asc(areas.governorate), asc(areas.name));
export type KnownArea = Awaited<ReturnType<typeof knownAreas>>[number];
export type OpenArea = Omit<KnownArea, "isServed">;

export const openAreas = async (tx: Tx): Promise<OpenArea[]> =>
  (await knownAreas(tx)).filter(({ isServed }) => isServed).map(({ isServed: _, ...area }) => area);

export const NOT_SERVED = "لا نوصل إلى هذه المنطقة الآن";
