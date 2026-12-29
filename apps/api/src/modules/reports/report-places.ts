/** المكان الذي يُعدّ فيه التقرير: نطاق من يسأل، ثم ما اختاره داخله */
import type { Branch, ReportPlace } from "@dahab/shared";
import { and, eq, type SQL, sql } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import type { Tx } from "../../db/client.ts";
import { branches } from "../../db/schema/index.ts";
import { type Filter, named } from "../../exports/filters.ts";
import type { Actor } from "../../lib/actor.ts";
import { branchesInScope, branchIdsOfRegion, inBranches } from "../../lib/scope.ts";
import { selectBranches } from "../organization/branches.service.ts";

export const branchesOf = (
  tx: Tx,
  actor: Actor,
  { regionId, branchId }: ReportPlace,
): Promise<Branch[]> =>
  selectBranches(
    tx,
    and(
      branchesInScope(actor),
      regionId ? eq(branches.regionId, regionId) : undefined,
      branchId ? eq(branches.id, branchId) : undefined,
    ),
  );

/** ما كان في فرع واحد من هذا المكان، داخل نطاق السائل. لأي جدول فيه عمود فرع */
export const inPlace = (
  actor: Actor,
  branch: PgColumn,
  { regionId, branchId }: ReportPlace,
): SQL | undefined =>
  and(
    inBranches(actor, branch),
    regionId ? sql`${branch} in ${branchIdsOfRegion(regionId)}` : undefined,
    branchId ? eq(branch, branchId) : undefined,
  );

/** المكان كما يُكتب في رأس الملف */
export const placeFilters = ({ regionId, branchId }: ReportPlace): Filter[] => [
  ["الإقليم", named("region", regionId)],
  ["الفرع", named("branch", branchId)],
];
