"use client";

import { can, type Merchant, type StaffUpload, UPLOAD_LIMITS } from "@dahab/shared";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Download, FileSpreadsheet } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { ChooseOption } from "@/components/choices";
import { FilePick } from "@/components/file-pick";
import {
  Button,
  FormError,
  fieldErrors,
  Notice,
  Panel,
  PanelTitle,
  SelectField,
} from "@/components/ui";
import { MerchantPicker } from "@/features/merchants/merchant-picker";
import { api, queryString, RequestError } from "@/lib/api";
import { downloadFile } from "@/lib/download";
import { formatNumber } from "@/lib/format";
import {
  branchesQuery,
  goodsAskedQuery,
  merchantQuery,
  RARELY,
  useMe,
  useSave,
} from "@/lib/queries";
import { useUploadScope } from "@/lib/upload-queries";

export function UploadPanel() {
  const me = useMe();
  const scope = useUploadScope();
  if (!can(me, "shipments.write")) return null;
  return <Upload key={scope} scope={scope} />;
}

type Selection = {
  expectedOriginBranchId: number;
  file: File;
  merchantId: number;
  store: number | null;
};

/** لا يبدأ رفع الملف حتى يُعرف المنشأ. الاختيار يتبع نطاق العمل ولا ينتقل إلى جلسة أخرى. */
function Upload({ scope }: { scope: string }) {
  const me = useMe();
  const router = useRouter();
  const [picked, setPicked] = useState<Merchant>();
  const [storeId, setStoreId] = useState("");
  const sending = useRef(false);
  const template = useMutation({ mutationFn: () => downloadFile("/shipment-uploads/template") });
  const send = useSave(({ file, merchantId, store, expectedOriginBranchId }: Selection) =>
    api<StaffUpload>(
      `/shipment-uploads${queryString({ name: file.name.slice(-120), merchantId, store, expectedOriginBranchId })}`,
      { method: "POST", body: file },
    ),
  );
  const busy = send.isPending || send.isSuccess;
  const allowed = can(me, "merchants.read");
  const file = merchantQuery(picked?.id ?? 0);
  const info = useQuery({
    ...file,
    queryKey: [...file.queryKey, scope],
    enabled: allowed && !!picked && !busy,
    retry: false,
    staleTime: RARELY,
    refetchOnMount: "always",
  });
  const merchant =
    picked && info.isSuccess && !info.isPlaceholderData && info.data.id === picked.id
      ? info.data
      : undefined;
  const region = me.scope === "region";
  const directory = region && can(me, "branches.read") && !!merchant?.isActive;
  const branches = useQuery({
    ...branchesQuery,
    queryKey: [...branchesQuery.queryKey, scope],
    enabled: directory && !busy,
    retry: false,
  });
  const accessible = (id: number) =>
    me.scope === "company" ||
    (me.scope === "branch"
      ? id === me.branchId
      : region &&
        me.regionId !== null &&
        (!directory ||
          (branches.isSuccess &&
            branches.data.some((row) => row.id === id && row.regionId === me.regionId))));
  const active = merchant?.stores.filter((s) => s.isActive) ?? [];
  const stores = active.filter((s) => accessible(s.branchId));
  const selected = storeId
    ? stores.find((s) => String(s.id) === storeId)
    : stores.length === 1
      ? stores[0]
      : undefined;
  const branch =
    selected?.branchId ?? (!active.length && !storeId ? merchant?.branchId : undefined);
  const eligible = !!merchant?.isActive && branch !== undefined && accessible(branch);
  // موظف الإقليم بلا دليل فروع يتحقق من المتجر المختار عبر صلاحية إدخال الشحنات.
  const verify = eligible && region && !directory;
  const asked = goodsAskedQuery(merchant?.id ?? 0, selected?.id ?? null);
  const check = useQuery({
    ...asked,
    queryKey: [...asked.queryKey, "upload", scope, branch ?? null],
    enabled: verify && !busy,
    retry: false,
    refetchOnMount: "always",
  });
  const failed = info.isError
    ? info
    : directory && branches.isError
      ? branches
      : verify && check.isError
        ? check
        : null;
  const loading =
    !!picked &&
    (info.isFetching ||
      info.isPending ||
      (directory && (branches.isFetching || branches.isPending)) ||
      (verify && (check.isFetching || check.isPending)));
  const ready = eligible && !failed && !loading && (!verify || check.isSuccess);
  const problem = Object.values(fieldErrors(send.error))[0];
  const accept = (file: File) => {
    if (!ready || branch === undefined || !merchant || busy || sending.current) return;
    sending.current = true;
    send.mutate(
      {
        file,
        expectedOriginBranchId: branch,
        merchantId: merchant.id,
        store: selected?.id ?? null,
      },
      {
        onSuccess: ({ id }) => router.push(`/shipments/files/${id}`),
        onError: (error) => {
          sending.current = false;
          if (
            error instanceof RequestError &&
            (error.code === "origin_changed" || error.fields.store || error.fields.merchantId)
          ) {
            setStoreId("");
            setPicked(undefined);
          }
        },
      },
    );
  };
  return (
    <Panel>
      <PanelTitle
        aside={
          <Button variant="quiet" busy={template.isPending} onClick={() => template.mutate()}>
            <Download aria-hidden className="size-4" />
            نزّل نموذجاً فارغاً
          </Button>
        }
      >
        ملف جديد
      </PanelTitle>
      <div className="grid min-w-0 gap-3 px-4 pb-4 sm:px-5">
        {!allowed ? (
          <Notice tone="warn">تحتاج صلاحية قراءة التجار لاختيار تاجر ورفع ملفه.</Notice>
        ) : (
          <fieldset disabled={busy} className="grid min-w-0 items-start gap-4 lg:grid-cols-2">
            <div className="grid min-w-0 gap-3 wrap-anywhere">
              <MerchantPicker
                scope={scope}
                value={merchant ?? picked}
                onChange={(next) => {
                  if (busy || sending.current) return;
                  setPicked(next);
                  setStoreId("");
                  send.reset();
                }}
              />
              {merchant?.isActive && (stores.length > 1 || storeId) && (
                <SelectField
                  label="المتجر"
                  value={selected?.id ?? ""}
                  onChange={(event) => {
                    if (busy || sending.current) return;
                    setStoreId(event.target.value);
                    send.reset();
                  }}
                >
                  <ChooseOption />
                  {stores.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} · {s.branchName}
                    </option>
                  ))}
                </SelectField>
              )}
              {busy ? (
                <p role="status" className="font-semibold wrap-anywhere">
                  جارٍ فتح الملف للمراجعة… <bdi>{send.variables?.file.name}</bdi>
                </p>
              ) : loading ? (
                <p role="status">نتحقق من منشأ الشحنات…</p>
              ) : failed ? (
                <Notice tone="bad">
                  <p>تعذّر التحقق من التاجر أو فرع المنشأ.</p>
                  <Button variant="secondary" onClick={() => void failed.refetch()}>
                    إعادة المحاولة
                  </Button>
                </Notice>
              ) : picked && !merchant?.isActive ? (
                <Notice tone="bad">التاجر غير متاح. اختر تاجراً نشطاً.</Notice>
              ) : storeId && !selected ? (
                <Notice tone="warn">
                  المتجر المختار غير متاح.{" "}
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setStoreId("");
                      send.reset();
                    }}
                  >
                    ألغِ اختيار المتجر
                  </Button>
                </Notice>
              ) : merchant && !eligible && !stores.length ? (
                <Notice tone="warn">
                  {active.length ? "لا يوجد متجر نشط ضمن نطاق عملك." : "فرع المنشأ خارج نطاق عملك."}
                </Notice>
              ) : null}
            </div>
            <div className="grid min-w-0 gap-2 rounded-control bg-sand p-4">
              <p className="flex items-center gap-2 font-semibold">
                <FileSpreadsheet aria-hidden className="size-5 shrink-0" />
                {ready ? "راجع المنشأ ثم اختر الملف" : "ملف الشحنات"}
              </p>
              {ready && merchant && (
                <p className="wrap-anywhere">
                  فرع المنشأ: <bdi>{selected?.branchName ?? merchant.branchName}</bdi>
                  {selected && (
                    <>
                      {" "}
                      · المتجر: <bdi>{selected.name}</bdi>
                    </>
                  )}
                </p>
              )}
              <p className="text-sm text-muted">
                Excel أو CSV حتى {formatNumber(UPLOAD_LIMITS.rows)} سطر و
                {formatNumber(UPLOAD_LIMITS.bytes / 1024 / 1024)} ميغابايت. راجع السطور وصحّحها قبل
                إنشاء الشحنات.
              </p>
              {ready && (
                <div
                  key={JSON.stringify([merchant?.id, selected?.id, branch])}
                  className="flex min-w-0 max-sm:*:grow"
                >
                  <FilePick
                    label="اختر ملفه"
                    name="ملف الشحنات"
                    accept=".xlsx,.csv"
                    variant="gold"
                    size="main"
                    busy={busy}
                    onPick={accept}
                  />
                </div>
              )}
            </div>
          </fieldset>
        )}
        {problem && <Notice tone="bad">{problem}</Notice>}
        <FormError error={send.error ?? template.error} />
      </div>
    </Panel>
  );
}
