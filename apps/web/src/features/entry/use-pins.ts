import { type AssignQuestion, can, type Merchant } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useFilters } from "@/lib/filters";
import { numberOrNull } from "@/lib/form";
import { branchesQuery, merchantQuery, useMe } from "@/lib/queries";

/** ما ثُبّت لكل وصل. في الرابط، فيبقى بعد تحديث الصفحة */
export function usePins() {
  const [pins, set] = useFilters("merchantId", "storeId", "governorate", "courierId", "isHere");
  /** تاجر كل وصل غير الذي قبله: يُختار من جديد بعد الحفظ */
  const [isMerchantKept, keepMerchant] = useState(true);
  /** سؤال وافق عليه لهذا المندوب لا يُعاد مع كل وصل */
  const [agreed, setAgreed] = useState<{ courierId: string; accepted: AssignQuestion[] }>();
  const me = useMe();
  const mayStore = can(me, "shipments.store");
  const courierId = mayStore && can(me, "couriers.supervise") ? pins.courierId : "";
  const accepted = courierId && agreed?.courierId === courierId ? agreed.accepted : [];
  const merchantId = numberOrNull(pins.merchantId);
  const found = useQuery({ ...merchantQuery(merchantId ?? 0), enabled: merchantId !== null });
  const merchant = merchantId === null ? undefined : found.data;
  const branches = useQuery(branchesQuery).data ?? [];
  const active = merchant?.stores.filter((store) => store.isActive) ?? [];
  // متجر في فرع آخر يضيف له ذلك الفرع
  const stores = active.filter(({ branchId }) => branches.some(({ id }) => id === branchId));
  const storeId =
    numberOrNull(pins.storeId) ?? (stores.length === 1 ? stores[0]?.id : null) ?? null;
  const store = stores.find(({ id }) => id === storeId);
  return {
    merchant,
    stores,
    store,
    branchId: store?.branchId ?? merchant?.branchId,
    governorate: pins.governorate,
    courierId,
    /** ما يُسند إلى مندوب عندنا في المخزن */
    isHere: mayStore && (pins.isHere === "true" || courierId !== ""),
    /** عُرف التاجر، ومتجره إذا كان له متاجر */
    sender:
      merchant && (active.length === 0 || store)
        ? { merchantId: merchant.id, storeId: store?.id ?? null }
        : undefined,
    accepted,
    accept: (question: AssignQuestion) => {
      const all = [...accepted, question];
      setAgreed({ courierId, accepted: all });
      return all;
    },
    isMerchantKept,
    keepMerchant,
    set,
    chooseMerchant: (next: Merchant | undefined) =>
      set({
        ...{ merchantId: String(next?.id ?? ""), storeId: "" },
        // مندوب فرع آخر لا يحمل شحنات هذا
        ...(next && next.branchId !== merchant?.branchId && { courierId: "" }),
      }),
  };
}
export type Pins = ReturnType<typeof usePins>;
