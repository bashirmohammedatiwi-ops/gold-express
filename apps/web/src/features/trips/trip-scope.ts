import { can, dayOfText } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useRef } from "react";
import { meQuery, useMe } from "@/lib/queries";

export const validTripId = (id: string) => /^[1-9]\d{0,9}$/.test(id) && Number(id) <= 2147483647;
export function tripDay(value: string) {
  if (!value) return "";
  if (/^today(-\d{1,3})?$/.test(value)) return dayOfText(value);
  return /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value
    ? value
    : null;
}
export function useTripScope() {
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
    can(me, "shipments.read") &&
    (me.scope !== "branch" || me.branchId !== null) &&
    (me.scope !== "region" || me.regionId !== null);
  const costs = can(me, "money.read") || can(me, "cash.approve") || can(me, "branches.write");
  return { me, scope, allowed, costs };
}

/** يحرس النقرة التالية حتى قبل أن يرسم React حالة الإرسال. */
export function useTripLock() {
  const lock = useRef(false);
  return {
    begin: () => {
      if (lock.current) return false;
      lock.current = true;
      return true;
    },
    release: () => {
      lock.current = false;
    },
  };
}
