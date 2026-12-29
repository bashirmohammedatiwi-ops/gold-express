"use client";

import type { CustomerMessage, OwnShipment } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { FileSpreadsheet } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ChooseOption, NamedOptions } from "@/components/choices";
import { ButtonLink, More, Notice, Panel, SelectField } from "@/components/ui";
import { MessageReader } from "@/features/shipments/message-reader";
import { valuesOf } from "@/features/shipments/shipment-input";
import { numberOrNull } from "@/lib/form";
import { useSave } from "@/lib/queries";
import { send } from "../api";
import { useMember } from "../queries";
import { NEW_ORDER } from "../shell/nav";
import { PortalPage } from "../shell/page";
import { OrderForm } from "./order-form";
import { ownAreasQuery } from "./queries";

/** إضافة طلب. بعد الحفظ شاشة أخرى تقول أين هو وما الخطوة التالية */
export function NewOrder() {
  const router = useRouter();
  const { stores, isMerchantActive } = useMember();
  const areas = useQuery(ownAreasQuery).data;
  const [storeId, setStoreId] = useState(stores.length === 1 ? String(stores[0]?.id) : "");
  // نفسه إذا أُعيد الإرسال بعد انقطاع، فلا يُحفظ الطلب مرتين
  const [requestId] = useState(() => crypto.randomUUID());
  const [read, setRead] = useState<{ message: CustomerMessage; at: number }>();
  const save = useSave((body: object) => send<OwnShipment>("/shipments", body));
  return (
    <PortalPage
      title="طلب جديد"
      description="يبقى عندك حتى تسلّمه للمندوب"
      actions={
        <ButtonLink href="/uploads">
          <FileSpreadsheet aria-hidden className="size-5" />
          طلبات كثيرة؟ من Excel
        </ButtonLink>
      }
    >
      {!isMerchantActive && (
        <Notice tone="bad">حساب التاجر متوقف الآن، فلا تُقبل طلبات جديدة.</Notice>
      )}
      <Panel className="grid gap-4 px-5 py-2">
        {stores.length > 1 && (
          <div className="pt-3 sm:max-w-sm">
            <SelectField
              label="من أي متجر؟"
              value={storeId}
              onChange={(event) => setStoreId(event.target.value)}
              required
            >
              <ChooseOption />
              <NamedOptions items={stores} />
            </SelectField>
          </div>
        )}
        <More label="عندك رسالة الزبون؟ الصقها ونرتبها لك">
          <div data-instant className="pb-4">
            <MessageReader
              areas={areas}
              onRead={(message) => setRead({ message, at: Date.now() })}
            />
          </div>
        </More>
      </Panel>
      {read && <Notice tone="good">رتبنا ما فهمناه من الرسالة. راجعه، وأكمل ما بقي فارغاً.</Notice>}
      <OrderForm
        key={read?.at}
        {...(read && { start: valuesOf(read.message) })}
        storeId={numberOrNull(storeId)}
        looksUpCustomer
        save={save}
        submitLabel="احفظ الطلب"
        below="لا يُرسل شيء الآن. بعد الحفظ تطبع ملصقه."
        onSave={(body) =>
          save.mutate(
            { ...body, requestId, storeId: numberOrNull(storeId) },
            { onSuccess: ({ number }) => router.replace(`${NEW_ORDER}?saved=${number}`) },
          )
        }
      />
    </PortalPage>
  );
}
