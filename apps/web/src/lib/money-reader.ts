import { can, type Me, toLatinDigits } from "@dahab/shared";
import { useMe } from "./queries";
import { useTicketScope } from "./ticket-scope";

/** يشمل الدور الفعلي والتغطية وصلاحيات الجلسة. تتوقف القراءة إذا تعذّر التحقق منها. */
export function useMoneyReader() {
  const me = useMe();
  const scope = useTicketScope();
  return { me, scope, expectedUserId: me.id };
}

export function cashBranch(me: Me["user"], raw: string) {
  if (!raw) return "";
  const id = toLatinDigits(raw.trim());
  if (
    !/^[1-9]\d*$/.test(id) ||
    Number(id) > 2147483647 ||
    (me.scope === "branch" && String(me.branchId) !== id)
  )
    return null;
  return id;
}

export const seesDesk = (me: Me["user"]) =>
  can(me, "cash.receive") || can(me, "couriers.supervise") || can(me, "money.read");
