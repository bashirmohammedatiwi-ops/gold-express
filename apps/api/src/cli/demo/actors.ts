/** موظف وهمي يستعمل الخدمات بصلاحيات دوره، كأنه دخل من هاتفه */
import { DEFAULT_ROLES } from "@dahab/shared";
import type { Actor } from "../../lib/actor.ts";
import type { DemoUser } from "./company.ts";

export const META = { ip: "127.0.0.1", userAgent: null };

export function actorFrom(user: DemoUser): Actor {
  const role = DEFAULT_ROLES.find(({ key }) => key === user.role);
  if (!role) throw new Error(`no role ${user.role}`);
  const { id, fullName, scope, regionId, branchId, stationId } = user;
  const { permissions, grants } = role;
  return {
    id,
    fullName,
    role: role.key,
    scope,
    regionId,
    branchId,
    branchRegionId: null,
    stationId,
    permissions,
    grants,
  };
}
