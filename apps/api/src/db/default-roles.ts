/** أدوار الشركة الأصلية: تُضاف أول مرة، ثم يصلها جديد كل نسخة بلا أن تضيع تعديلات الإدارة */
import { isDeepStrictEqual } from "node:util";
import {
  DEFAULT_ROLES,
  PERMISSION_LABELS,
  PERMISSIONS,
  type RoleDefinition,
  SENSITIVE_PERMISSIONS,
} from "@dahab/shared";
import { eq, sql } from "drizzle-orm";
import { changes, NO_REQUEST, writeAudit } from "../lib/audit.ts";
import { labelsOf } from "../lib/roles.ts";
import type { Tx } from "./client.ts";
import { type OfferedRole, roleScopes, roles } from "./schema/index.ts";

type StoredRole = typeof roles.$inferSelect;

const offerOf = ({ label, hint, permissions, grants, scopes }: RoleDefinition): OfferedRole => ({
  label,
  hint,
  permissions: [...permissions],
  grants: [...grants],
  scopes: [...scopes],
});

/**
 * ما أضافته النسخة يُضاف، وما سحبته يُسحب، وما غيّرته الإدارة يبقى كما غيّرته.
 * دور بلا offered سبق هذا المسار، فلا نعرف ما نقصه أحد منه: يأخذ كل ما ينقصه مرة واحدة، ولا يُسحب منه شيء.
 */
function merged<T extends string>(mine: readonly T[], before: readonly T[], now: readonly T[]) {
  const withdrawn = before.filter((item) => !now.includes(item));
  const added = now.filter((item) => !before.includes(item) && !mine.includes(item));
  return [...mine.filter((item) => !withdrawn.includes(item)), ...added];
}

/** يعمل مع كل ترحيل، وتكراره لا يغير شيئاً */
export async function upgradeDefaultRoles(
  tx: Tx,
  definitions: readonly RoleDefinition[] = DEFAULT_ROLES,
): Promise<void> {
  for (const definition of definitions) {
    const [stored] = await tx.select().from(roles).where(eq(roles.key, definition.key));
    if (stored) await upgrade(tx, stored, definition);
    else await add(tx, definition);
  }
}

async function add(tx: Tx, definition: RoleDefinition): Promise<void> {
  const offered = offerOf(definition);
  const { label, hint, permissions, grants, scopes } = offered;
  const { key, requiresMfa } = definition;
  await tx.insert(roles).values({
    key,
    label: await freeLabel(tx, key, label),
    hint,
    permissions,
    grants,
    requiresMfa,
    offered,
  });
  await tx.insert(roleScopes).values(scopes.map((scope) => ({ role: key, scope })));
}

async function upgrade(tx: Tx, stored: StoredRole, definition: RoleDefinition): Promise<void> {
  const now = offerOf(definition);
  if (isDeepStrictEqual(stored.offered, now)) return;
  // لا نعرف ما عرضناه عليه، فلا نحسب ما أضافته الإدارة مسحوباً
  const before = stored.offered ?? { ...now, permissions: [], grants: [] };
  // صلاحية حُذفت من الكود لا يفحصها أحد، ووجودها يكسر شاشة الأدوار
  const permissions = merged(stored.permissions, before.permissions, now.permissions).filter(
    (permission) => PERMISSIONS.includes(permission),
  );
  const next = {
    label:
      stored.label === before.label ? await freeLabel(tx, stored.key, now.label) : stored.label,
    hint: stored.hint === before.hint ? now.hint : stored.hint,
    permissions,
    grants: merged(stored.grants, before.grants, now.grants),
    requiresMfa:
      stored.requiresMfa || permissions.some((one) => SENSITIVE_PERMISSIONS.includes(one)),
  };
  await tx
    .update(roles)
    .set({ ...next, offered: now })
    .where(eq(roles.key, stored.key));
  // النطاق يُزاد ولا يُسحب: قد يحمله موظف الآن، ومن يسحبه ينقل أصحابه أولاً من الشاشة
  await tx
    .insert(roleScopes)
    .values(now.scopes.map((scope) => ({ role: stored.key, scope })))
    .onConflictDoNothing();
  const diff = changes(await described(tx, stored), await described(tx, next));
  if (!diff) return;
  await writeAudit(tx, NO_REQUEST, {
    actor: null,
    action: "role.upgraded",
    entity: { id: stored.key, label: next.label },
    ...diff,
  });
}

/** الإدارة قد أعطت هذا الاسم لدور أضافته */
async function freeLabel(tx: Tx, key: string, label: string): Promise<string> {
  const [taken] = await tx
    .select({ key: roles.key })
    .from(roles)
    .where(sql`${roles.label} = ${label} and ${roles.key} <> ${key}`);
  return taken ? `${label} (دور النظام)` : label;
}

type Shown = Pick<StoredRole, "label" | "hint" | "permissions" | "grants" | "requiresMfa">;
const described = async (tx: Tx, role: Shown) => ({
  label: role.label,
  hint: role.hint,
  permissions: role.permissions
    .map((permission) => PERMISSION_LABELS[permission] ?? permission)
    .sort()
    .join("، "),
  grants: (await labelsOf(tx, role.grants)).join("، "),
  requiresMfa: role.requiresMfa,
});
