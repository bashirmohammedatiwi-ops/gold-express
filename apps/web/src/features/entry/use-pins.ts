import { type AssignQuestion, can, type Merchant } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useState, useTransition } from "react";
import { useFilters } from "@/lib/filters";
import { isoDate } from "@/lib/format";
import { branchesQuery, goodsAskedQuery, merchantQuery, useMe } from "@/lib/queries";
import { courierRowsQuery } from "@/lib/work-queries";

const idOf = (text: string) =>
  /^[1-9]\d*$/.test(text) && Number.isSafeInteger(Number(text)) ? Number(text) : undefined;

/** يطابق فرع المنشأ المتجر النشط، ولا يعود لفرع التاجر إن كان له متجر نشط. */
export function usePins(scope: string) {
  const [pins, replace] = useFilters("merchantId", "storeId", "governorate", "courierId", "isHere");
  // بعد رفض المنشأ لا تؤخذ بيانات من طلب بدأ قبل الرفض، حتى إذا بقي رقم المتجر نفسه.
  const [revision, refresh] = useState("");
  const directoryScope = revision ? JSON.stringify([scope, revision]) : scope;
  const [switching, startTransition] = useTransition();
  const set = (change: Parameters<typeof replace>[0]) => startTransition(() => replace(change));
  const [isMerchantKept, keepMerchant] = useState(true);
  const [agreed, setAgreed] = useState<{ key: string; day: string; accepted: AssignQuestion[] }>();
  const me = useMe();
  const canReadMerchants = can(me, "merchants.read");
  const canStore = can(me, "shipments.store");
  const canAssign = canStore && can(me, "couriers.supervise");
  const { courierId } = pins;
  const badAssignment = (!canAssign && !!courierId) || (!canStore && pins.isHere === "true");
  const merchantId = idOf(pins.merchantId);
  const read = canReadMerchants && merchantId !== undefined;
  const file = merchantQuery(merchantId ?? 0);
  const found = useQuery({
    ...file,
    queryKey: [...file.queryKey, directoryScope],
    enabled: read,
    retry: false,
  });
  const merchant = read && found.isSuccess && found.data.id === merchantId ? found.data : undefined;
  const active = merchant?.stores.filter((s) => s.isActive) ?? [];
  const region = me.scope === "region";
  const directory = region && !!merchant?.isActive && can(me, "branches.read");
  const branches = useQuery({
    ...branchesQuery,
    queryKey: [...branchesQuery.queryKey, directoryScope],
    enabled: directory,
  });
  // عندما لا يملك موظف الإقليم دليل الفروع، يتحقق الخادم من المنشأ المختار عبر شروط البضاعة.
  const eligible = (id: number) =>
    me.scope === "company" ||
    (me.scope === "branch"
      ? id === me.branchId
      : region &&
        (!directory ||
          (branches.isSuccess &&
            me.regionId !== null &&
            branches.data.some((b) => b.id === id && b.regionId === me.regionId))));
  const stores = active.filter((s) => eligible(s.branchId));
  // لا نغيّر منشأ وصل مفتوح عند تحديث ملف التاجر تلقائياً.
  const selection = JSON.stringify([pins.merchantId, pins.storeId]);
  const [fixed, fix] = useState<{ selection: string; storeId: number | null; branchId: number }>();
  const locked = fixed?.selection === selection ? fixed : undefined;
  if (fixed && !locked) fix(undefined);
  const storeId = pins.storeId
    ? idOf(pins.storeId)
    : locked
      ? locked.storeId
      : stores.length === 1
        ? stores[0]?.id
        : undefined;
  const selected = stores.find((s) => s.id === storeId);
  const proposed =
    selected?.branchId ?? (!active.length && !pins.storeId ? merchant?.branchId : undefined);
  const changedOrigin =
    !!locked &&
    !!merchant &&
    (!directory || branches.isSuccess) &&
    (locked.branchId !== proposed || locked.storeId !== (selected?.id ?? null));
  const origin = changedOrigin ? undefined : proposed;
  const store = changedOrigin ? undefined : selected;
  if (!locked && origin !== undefined && merchant?.isActive && eligible(origin))
    fix({ selection, storeId: store?.id ?? null, branchId: origin });
  const candidate =
    merchant?.isActive && origin !== undefined && eligible(origin) && can(me, "shipments.write")
      ? { merchantId: merchant.id, storeId: store?.id ?? null }
      : undefined;
  const asked = goodsAskedQuery(candidate?.merchantId ?? 0, candidate?.storeId ?? null);
  const rules = useQuery({
    ...asked,
    queryKey: [...asked.queryKey, origin ?? null, directoryScope],
    enabled: !!candidate,
  });
  const verified = !!candidate && rules.isSuccess && !rules.isPlaceholderData;
  const sender = verified ? candidate : undefined;
  const branchId = verified ? origin : undefined;
  const list = canAssign && branchId !== undefined;
  const roster = courierRowsQuery(branchId ?? 0);
  const rows = useQuery({
    ...roster,
    queryKey: [...roster.queryKey, directoryScope],
    enabled: list,
    retry: false,
    placeholderData: undefined,
  });
  const couriers = list && rows.isSuccess ? rows.data.filter((c) => c.isActive && !c.onLeave) : [];
  const couriersLoading = list && rows.isPending;
  const couriersFailed = list && rows.isError;
  const validCourier = !!courierId && couriers.some((c) => c.courierId === courierId);
  const loading =
    switching ||
    (read && found.isPending) ||
    (directory && branches.isPending) ||
    (!!candidate && rules.isPending) ||
    couriersLoading;
  let problem: string | undefined;
  let retry: (() => void) | undefined;
  if (!canReadMerchants) problem = "تحتاج صلاحية قراءة التجار لاختيار التاجر.";
  else if (!can(me, "shipments.write")) problem = "لم تعد لديك صلاحية إدخال الطلبات.";
  else if (badAssignment) problem = "التثبيت لا يطابق صلاحياتك الحالية. ألغِه قبل الحفظ.";
  else if (pins.merchantId && !merchantId) problem = "رقم التاجر في الرابط غير صالح.";
  else if (read && found.isError) {
    problem = "تعذّرت قراءة بيانات التاجر.";
    retry = () => void found.refetch();
  } else if (merchant && !merchant.isActive) problem = "التاجر متوقف. اختر تاجراً نشطاً.";
  else if (directory && branches.isError) {
    problem = "تعذّر التحقق من فروع الإقليم.";
    retry = () => void branches.refetch();
  } else if (!loading) {
    if (!merchant && (courierId || pins.storeId)) problem = "اختر التاجر للتحقق من التثبيت.";
    else if (changedOrigin) problem = "تغيّر متجر الوصل أو فرع المنشأ. راجع الاختيار قبل الحفظ.";
    else if (pins.storeId && !store) problem = "المتجر المثبّت غير متاح ضمن نطاق عملك.";
    else if (active.length > 0 && !stores.length)
      problem = "لا يوجد متجر نشط لهذا التاجر ضمن نطاق عملك.";
    else if (active.length > 0 && !store) problem = "اختر المتجر الذي يصدر عنه الوصل.";
    else if (merchant && !candidate) problem = "فرع المنشأ خارج نطاق عملك.";
    else if (candidate && rules.isError) {
      problem = "تعذّر التحقق من فرع المنشأ وشروط البضاعة.";
      retry = () => void rules.refetch();
    } else if (couriersFailed) {
      problem = "تعذّر تحميل مندوبي الفرع.";
      retry = () => void rows.refetch();
    } else if (courierId && !validCourier)
      problem = "المندوب المثبّت غير متاح لهذا الفرع. اختر غيره أو ألغِ التثبيت.";
  }
  const blocked = switching || !sender || badAssignment || (!!courierId && !validCourier);
  const key =
    validCourier && !blocked
      ? JSON.stringify([me.id, branchId, merchantId, store?.id, courierId])
      : "";
  if (agreed && agreed.key !== key) setAgreed(undefined);
  const acceptedNow = () =>
    agreed && agreed.key === key && agreed.day === isoDate() ? agreed.accepted : [];
  return {
    scope,
    resolvingMerchant: read && found.isPending,
    merchant,
    stores,
    store,
    branchId,
    sender,
    asked: verified ? rules.data : undefined,
    merchantId: pins.merchantId,
    storeId: pins.storeId,
    governorate: pins.governorate,
    canReadMerchants,
    canReadShipments: can(me, "shipments.read"),
    canStore,
    canAssign,
    badAssignment,
    loading,
    problem,
    retry,
    blocked,
    couriers,
    courierId,
    couriersLoading,
    couriersFailed,
    isHere: canStore && (pins.isHere === "true" || validCourier),
    get accepted() {
      return acceptedNow();
    },
    accept: (question: AssignQuestion) => {
      const all = [...acceptedNow(), question];
      if (key) setAgreed({ key, day: isoDate(), accepted: all });
      return all;
    },
    isMerchantKept,
    keepMerchant,
    set,
    changedOrigin,
    refreshOrigin: () => {
      fix(undefined);
      setAgreed(undefined);
      refresh(crypto.randomUUID());
      set({ courierId: "", isHere: "" });
    },
    reviewOrigin: () => {
      fix(undefined);
      setAgreed(undefined);
      set({ storeId: "", courierId: "", isHere: "" });
    },
    clearAssignment: () => set({ courierId: "", ...(!canStore && { isHere: "" }) }),
    chooseMerchant: (next: Merchant | undefined) =>
      set({ merchantId: String(next?.id ?? ""), storeId: "", courierId: "" }),
  };
}
export type Pins = ReturnType<typeof usePins>;
