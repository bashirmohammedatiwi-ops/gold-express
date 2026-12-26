/** المناطق: ما نوصل إليه الآن يختار منه التاجر، وكلها لمعرفة منطقة كُتبت نصاً */
import { asc, eq, sql } from "drizzle-orm";
import type { Tx } from "../../db/client.ts";
import { areas } from "../../db/schema/index.ts";

/** لا يستقبل فرعها شحنة جديدة، فلا نوصل إليها الآن. من يسأل قد لا يرى الفرع نفسه */
export const isServed = sql<boolean>`(select d.is_open from branch_directory d
  where d.id = ${areas}.branch_id)`;

export const knownAreas = (tx: Tx) =>
  tx
    .select({ id: areas.id, name: areas.name, governorate: areas.governorate, isServed })
    .from(areas)
    .where(eq(areas.isActive, true))
    .orderBy(asc(areas.governorate), asc(areas.name));
export type KnownArea = Awaited<ReturnType<typeof knownAreas>>[number];
export type OpenArea = Omit<KnownArea, "isServed">;

export const openAreas = async (tx: Tx): Promise<OpenArea[]> =>
  (await knownAreas(tx)).filter(({ isServed }) => isServed).map(({ isServed: _, ...area }) => area);

export const NOT_SERVED = "لا نوصل إلى هذه المنطقة الآن";
