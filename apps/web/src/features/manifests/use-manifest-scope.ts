import { can } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { SEES_MANIFESTS } from "@/lib/nav-tabs";
import { meQuery, useMe } from "@/lib/queries";

export const validId = (id: string) => /^[1-9]\d{0,9}$/.test(id) && Number(id) <= 2_147_483_647;

export function useManifestScope() {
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
    (me.scope !== "branch" || me.branchId !== null) &&
    (me.scope !== "region" || me.regionId !== null) &&
    SEES_MANIFESTS.some((permission) => can(me, permission));
  return { me, scope, allowed };
}
