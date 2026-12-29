/** المكان الذي يُعدّ فيه التقرير: نطاق من يسأل، ثم ما اختاره داخله */
import type { Branch, ReportPlace } from "@dahab/shared";
import { and, eq } from "drizzle-orm";
import type { Tx } from "../../db/client.ts";
import { branches } from "../../db/schema/index.ts";
import { type Filter, named } from "../../exports/filters.ts";
import type { Actor } from "../../lib/actor.ts";
import { branchesInScope } from "../../lib/scope.ts";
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

/** المكان كما يُكتب في رأس الملف */
export const placeFilters = ({ regionId, branchId }: ReportPlace): Filter[] => [
  ["الإقليم", named("region", regionId)],
  ["الفرع", named("branch", branchId)],
];
