/** أسماء من يعمل معنا وفروعهم. الاسم مكتوب أمام السائل في الشحنات والتذاكر، ولو كان من فرع آخر */
import { inArray } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import { users } from "../../db/schema/index.ts";
import { branchNameOf } from "../../lib/scope.ts";

export async function peopleNamed(
  tx: Tx,
  ids: string[],
): Promise<Map<string, { name: string; branch: string | null }>> {
  if (ids.length === 0) return new Map();
  const rows = await elevated(tx, () =>
    tx
      .select({ id: users.id, name: users.fullName, branch: branchNameOf(users.branchId) })
      .from(users)
      .where(inArray(users.id, ids)),
  );
  return new Map(rows.map(({ id, ...person }) => [id, person]));
}
