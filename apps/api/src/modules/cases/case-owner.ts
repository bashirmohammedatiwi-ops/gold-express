/** صاحب القضية ومهلتها: من يملك صلاحيتها في مكانها وعنده أقل القضايا. إذا لم يوجد تنتقل إلى من فوقه */
import {
  type Allowance,
  type CaseKind,
  DESKS,
  firstLevel,
  halved,
  type Permission,
  problemOf,
  TOP_LEVEL,
} from "@dahab/shared";
import { and, isNotNull, isNull, not, sql } from "drizzle-orm";
import type { Tx } from "../../db/client.ts";
import { cases, users } from "../../db/schema/index.ts";
import { findOwner, type Post, worksAt } from "../../lib/owners.ts";

import { CASE_ACCESS } from "./case-rules.ts";

interface Wanted {
  kind: CaseKind;
  /** null لما يحدث في الإدارة العامة */
  branchId: number | null;
  level: number;
  /** من تخصه القضية، أو من طلب القرار */
  except: readonly (string | null)[];
  /** غير صلاحية نوعها، كالموافقة على تعويض */
  permission?: Permission;
}

/** الدرجة التي تبدأ منها. ما لا فرع له يبدأ من الإدارة */
export const startLevel = (kind: CaseKind, branchId: number | null): number =>
  branchId === null || problemOf(kind).isPrivate ? TOP_LEVEL : firstLevel(problemOf(kind).desk);

/** يُنادى بصلاحية النظام: من فوق الفرع خارج نطاق من يفتحها */
export const postFor = (tx: Tx, { kind, permission, ...wanted }: Wanted): Promise<Post> =>
  findOwner(tx, {
    ...wanted,
    permissionAt: (level) =>
      permission ?? (level === 0 ? DESKS[problemOf(kind).desk].permission : "cases.decide"),
    always: CASE_ACCESS,
    load: sql`(select count(*) from ${cases}
      where ${cases.ownerId} = ${users.id} and ${cases.closedAt} is null)`,
  });

/** كل درجة فوق درجتها الأولى لها نصف مهلة ما قبلها */
export const allowanceAt = (kind: CaseKind, branchId: number | null, level: number): Allowance =>
  halved(problemOf(kind).allowance, Math.max(0, level - startLevel(kind, branchId)));

/** أُوقف صاحبها أو نُقل من مكانها أو فقد دوره */
export const OWNER_LEFT = and(
  isNull(cases.closedAt),
  isNotNull(cases.ownerId),
  not(worksAt(cases.ownerId, CASE_ACCESS, [cases.branchId, cases.otherBranchId], cases.isPrivate)),
);
