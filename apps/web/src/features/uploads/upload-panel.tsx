"use client";

import { type Merchant, type StaffUpload, UPLOAD_LIMITS } from "@dahab/shared";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ChooseOption, NamedOptions } from "@/components/choices";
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
import { api, queryString } from "@/lib/api";
import { downloadFile } from "@/lib/download";
import { formatNumber } from "@/lib/format";
import { merchantQuery, useSave } from "@/lib/queries";

/** التاجر ثم ملفه. يُقرأ فوراً ويُفتح، ولا تُنشأ منه شحنة قبل أن يراه */
export function UploadPanel() {
  const router = useRouter();
  const [picked, setPicked] = useState<Merchant>();
  const [storeId, setStoreId] = useState("");
  const merchant = useQuery({
    ...merchantQuery(picked?.id ?? 0),
    enabled: picked !== undefined,
  }).data;
  const stores = merchant?.stores.filter(({ isActive }) => isActive) ?? [];
  const asksStore = stores.length > 1;
  const template = useMutation({ mutationFn: () => downloadFile("/shipment-uploads/template") });
  const send = useSave((file: File) =>
    api<StaffUpload>(
      `/shipment-uploads${queryString({
        name: file.name.slice(-120),
        merchantId: picked?.id,
        store: storeId,
      })}`,
      { method: "POST", body: file },
    ),
  );
  const { file: refused, merchantId, store } = fieldErrors(send.error);
  return (
    <Panel>
      <PanelTitle
        aside={
          <Button variant="quiet" busy={template.isPending} onClick={() => template.mutate()}>
            نزّل نموذجاً فارغاً
          </Button>
        }
      >
        ملف جديد
      </PanelTitle>
      <div className="grid items-start gap-4 px-5 pb-5 lg:grid-cols-2">
        <MerchantPicker
          value={picked}
          onChange={(next) => {
            setPicked(next);
            setStoreId("");
            send.reset();
          }}
          error={merchantId}
        />
        {asksStore && (
          <SelectField
            label="المتجر"
            value={storeId}
            onChange={(event) => setStoreId(event.target.value)}
            error={store}
          >
            <ChooseOption />
            <NamedOptions items={stores} />
          </SelectField>
        )}
        {merchant && (!asksStore || storeId) && (
          <div className="flex flex-wrap items-center gap-3 lg:col-span-2">
            <FilePick
              label="اختر ملفه"
              name="ملف الشحنات"
              accept=".xlsx,.csv"
              variant="gold"
              size="main"
              busy={send.isPending}
              onPick={(file) =>
                send.mutate(file, {
                  onSuccess: ({ id }) => router.push(`/shipments/files/${id}`),
                })
              }
            />
            <p className="text-muted">
              Excel أو CSV، حتى {formatNumber(UPLOAD_LIMITS.rows)} سطر. نقرؤه أولاً ولا ننشئ شيئاً.
            </p>
          </div>
        )}
        {refused && (
          <div className="lg:col-span-2">
            <Notice tone="bad">{refused}</Notice>
          </div>
        )}
        <FormError error={send.error ?? template.error} />
      </div>
    </Panel>
  );
}
