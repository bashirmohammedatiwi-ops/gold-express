"use client";

import { canQuickEnter, type EntriesToday, type Shipment } from "@dahab/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRef, useState } from "react";
import { Page } from "@/components/page";
import { FormError, fieldErrors, Headline, Notice } from "@/components/ui";
import type { GoodsPhoto } from "@/features/shipments/goods-photos";
import { PaidLessNotice } from "@/features/shipments/paid-less-notice";
import { type MoreParcel, useMoreParcels } from "@/features/shipments/use-more-parcels";
import { api, queryString, RequestError } from "@/lib/api";
import { formatNumber } from "@/lib/format";
import { meQuery } from "@/lib/queries";
import { hasUnsaved } from "@/lib/unsaved";
import { type EntryAttempt, EntryForm, type Written } from "./entry-form";
import { EntryRecovery, originChanged, uncertainEntry } from "./entry-recovery";
import { LastEntry } from "./last-entry";
import { PinsPanel } from "./pins-panel";
import { usePins } from "./use-pins";

const workChanged = (error: unknown) =>
  error instanceof RequestError &&
  ([401, 403].includes(error.status) || ["work_changed", "request_reused"].includes(error.code));

const changed = (
  <Page title="إدخال الطلبات" search={false}>
    <Notice tone="warn">
      تغيّرت جلسة العمل. افتح الإدخال من جديد وراجع آخر وصل قبل كتابة غيره.
    </Notice>
  </Page>
);

interface Turn {
  /** يتغير كلما تبدل ما في الحقول من غير يد الكاتب، فتُرسم من جديد */
  key: string;
  /** يتغير مع كل وصل، فإعادة الإرسال عند انقطاع الإنترنت لا تكرره */
  requestId: string;
  written: Written;
}
const turnOf = (written: Written = {}, requestId: string = crypto.randomUUID()): Turn => ({
  key: crypto.randomUUID(),
  requestId,
  written,
});

/** نموذج وصل واحد لا ينتقل بين موظفين أو تغطيتين. */
export function EntryScreen() {
  const { data: me } = useQuery(meQuery);
  const user = me?.user;
  const scope = JSON.stringify([
    user?.id,
    me?.cover?.id,
    user?.scope,
    user?.regionId,
    user?.branchId,
    user?.role,
    user?.permissions.toSorted(),
  ]);
  const [opened] = useState(scope);
  if (!user || opened !== scope) return changed;
  if (!canQuickEnter(user))
    return (
      <Page title="إدخال الطلبات" search={false}>
        <Notice tone="warn">
          لا تسمح صلاحياتك الحالية بحفظ الوصل واسترجاع الشحنة. راجع مسؤول الصلاحيات.
        </Notice>
      </Page>
    );
  return <EntryDesk scope={scope} expectedUserId={user.id} />;
}

/** وصل بعد وصل، بلوحة المفاتيح وحدها */
function EntryDesk({ scope, expectedUserId }: { scope: string; expectedUserId: string }) {
  const pins = usePins(scope);
  const client = useQueryClient();
  const form = useRef<HTMLFormElement>(null);
  const [turn, setTurn] = useState(() => turnOf());
  const [photos, setPhotos] = useState<GoodsPhoto[]>([]);
  const more = useMoreParcels();
  /** ما حُفظ للتو، فالتراجع عنه يعيد حقوله */
  const [saved, setSaved] = useState<{
    shipment: Shipment;
    written: Written;
    parcels: readonly MoreParcel[];
  }>();
  const [undoBlocked, setUndoBlocked] = useState(false);
  const today = useQuery({
    enabled: pins.canReadShipments,
    queryKey: ["entries-today", scope],
    queryFn: ({ signal }) =>
      api<EntriesToday>(`/shipments/entries${queryString({ expectedUserId })}`, { signal }),
    retry: (count, error) => !workChanged(error) && count < 1,
  });
  const save = useMutation({
    retry: false,
    networkMode: "always",
    mutationFn: ({ body }: EntryAttempt) =>
      api<Shipment>("/shipments/entries", { method: "POST", body }),
    onError: (error) => {
      // لا نعيد تركيب النموذج كي لا تتحول بيانات بطاقة الزبون إلى كتابة يدوية عند تغيير التاجر أو الهاتف.
      if (originChanged(error)) pins.refreshOrigin();
    },
    onSuccess: (shipment, { written, parcels }) => {
      setSaved({ shipment, written, parcels });
      more.reset();
      setTurn(turnOf());
      setPhotos([]);
      if (!pins.isMerchantKept) pins.chooseMerchant(undefined);
      // التالي يُفتح حالاً، ولا ينتظر تحديث ما حوله
      // إعادة تركيب الحقول لا تستدعي إعادة جلب المناطق وشروط البضاعة.
      void client.invalidateQueries({
        refetchType: "none",
        predicate: ({ queryKey }) => queryKey[0] !== "areas" && queryKey[0] !== "goods-asked",
      });
      // قد تكون القراءة الأولى معلّقة بلا بيانات، فلا ندمج طلب ما بعد الحفظ معها.
      void client.cancelQueries({ queryKey: ["entries-today", scope], exact: true });
      void client.refetchQueries({
        queryKey: ["entries-today", scope],
        exact: true,
        type: "active",
      });
    },
  });
  if (undoBlocked || workChanged(today.error) || workChanged(save.error)) return changed;
  const errors = fieldErrors(save.error);
  const locked = save.isPending || uncertainEntry(save.error);

  return (
    <Page
      title="إدخال الطلبات"
      search={false}
      header={
        pins.canReadShipments && (
          <Headline
            value={
              <Link
                prefetch={false}
                href={`/shipments${queryString({ mine: "true", createdFrom: "today", createdTo: "today" })}`}
                className="hover:underline"
              >
                {today.data ? formatNumber(today.data.count) : "…"}
              </Link>
            }
            label="أدخلتها اليوم"
          />
        )
      }
    >
      {!pins.canReadShipments && (
        <p className="text-sm text-muted" role="status">
          {save.isSuccess && "حُفظ الوصل السابق. "}عدّاد اليوم وفحص التكرار والتراجع تتطلب صلاحية
          قراءة الشحنات.
        </p>
      )}
      <EntryRecovery save={save} />
      {/* تبقى الحقول نفسها في الصفحة، ولا تتبدل بيانات التاجر أو الطرود قبل حسم الوصل. */}
      <fieldset className="contents" disabled={locked} inert={locked}>
        <PinsPanel
          onMerchant={(merchant) => {
            pins.chooseMerchant(merchant);
            // رُفعت باسم التاجر الأول
            setPhotos([]);
          }}
          pins={pins}
          errors={errors}
          onGovernorate={(governorate) => {
            pins.set({ governorate });
            // يصل إلى الوصل المفتوح، وما كُتب فيه يبقى
            const now = form.current ? [...new FormData(form.current)] : [];
            const written = Object.fromEntries(now.map(([name, value]) => [name, String(value)]));
            setTurn(turnOf({ ...written, governorate, areaId: "" }, turn.requestId));
          }}
        />
        <LastEntry
          canRead={pins.canReadShipments}
          expectedUserId={expectedUserId}
          onFailure={(error) => {
            if (workChanged(error)) setUndoBlocked(true);
          }}
          last={today.data?.last}
          onUndone={(number) => {
            // وصل بدأ يكتبه لا يُمحى بتراجعه عن الذي قبله
            const isWriting = form.current !== null && hasUnsaved(form.current);
            if (saved?.shipment.number !== number || isWriting) return;
            setTurn(turnOf(saved.written));
            more.reset(saved.parcels);
          }}
        />
        <FormError error={today.error} />
        {saved && saved.shipment.number === today.data?.last?.number && (
          <PaidLessNotice shipment={saved.shipment} />
        )}
        <EntryForm
          key={turn.key}
          scope={scope}
          expectedUserId={expectedUserId}
          requestId={turn.requestId}
          written={turn.written}
          photos={photos}
          onPhotos={setPhotos}
          more={more}
          pins={pins}
          form={form}
          save={save}
          errors={errors}
        />
      </fieldset>
    </Page>
  );
}
