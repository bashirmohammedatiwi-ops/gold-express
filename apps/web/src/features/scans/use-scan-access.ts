import { can } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { SEES_SCANS } from "@/lib/nav-tabs";
import { meQuery, useMe } from "@/lib/queries";

export function useScanAccess() {
  const me = useMe();
  const cover = useQuery(meQuery).data?.cover?.id;
  const scope = JSON.stringify([
    me.id,
    cover,
    me.scope,
    me.branchId,
    me.regionId,
    me.role,
    me.permissions,
  ]);
  const allowed =
    SEES_SCANS.some((permission) => can(me, permission)) &&
    (me.scope !== "branch" || me.branchId !== null) &&
    (me.scope !== "region" || me.regionId !== null);
  return { me, scope, allowed };
}
