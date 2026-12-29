"use client";

import type { EntriesToday, Shipment } from "@dahab/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRef, useState } from "react";
import { Page } from "@/components/page";
import { FormError, fieldErrors, Headline } from "@/components/ui";
import type { GoodsPhoto } from "@/features/shipments/goods-photos";
import { PaidLessNotice } from "@/features/shipments/paid-less-notice";
import { type MoreParcel, useMoreParcels } from "@/features/shipments/use-more-parcels";
import { api, queryString } from "@/lib/api";
import { formatNumber, isoDate } from "@/lib/format";
import { hasUnsaved } from "@/lib/unsaved";
import { EntryForm, type Written } from "./entry-form";
import { LastEntry } from "./last-entry";
import { PinsPanel } from "./pins-panel";
import { usePins } from "./use-pins";

const TODAY = ["entries-today"];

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

/** وصل بعد وصل، بلوحة المفاتيح وحدها */
export function EntryScreen() {
  const pins = usePins();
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
  const today = useQuery({
    queryKey: TODAY,
    queryFn: () => api<EntriesToday>("/shipments/entries"),
  });
  const save = useMutation({
    mutationFn: ({ body }: { written: Written; body: object }) =>
      api<Shipment>("/shipments/entries", { method: "POST", body }),
    onSuccess: (shipment, { written }) => {
      setSaved({ shipment, written, parcels: more.parcels });
      more.reset();
      setTurn(turnOf());
      setPhotos([]);
      if (!pins.isMerchantKept) pins.chooseMerchant(undefined);
      // التالي يُفتح حالاً، ولا ينتظر تحديث ما حوله
      void client.invalidateQueries();
    },
  });
  const errors = fieldErrors(save.error);
  const day = isoDate();

  return (
    <Page
      title="إدخال متتابع"
      description="امسح الوصل واكتب زبونه، والتالي يُفتح وحده"
      search={false}
      header={
        <Headline
          value={
            <Link
              href={`/shipments${queryString({ mine: "true", createdFrom: day, createdTo: day })}`}
              className="hover:underline"
            >
              {today.data ? formatNumber(today.data.count) : "…"}
            </Link>
          }
          label="أدخلتها اليوم"
        />
      }
    >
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
    </Page>
  );
}
