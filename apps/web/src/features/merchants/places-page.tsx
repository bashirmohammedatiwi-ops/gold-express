"use client";

import { can, type MerchantPlaceRow, PLACE_LACK_CODES, PLACE_LACKS } from "@dahab/shared";
import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { BranchFilter } from "@/components/choices";
import { Page } from "@/components/page";
import {
  Button,
  Dialog,
  FormActions,
  fieldErrors,
  ListState,
  LoadMore,
  Panel,
  SearchInput,
  Strip,
  Table,
  Toggle,
  textLink,
} from "@/components/ui";
import { CourierField } from "@/features/handovers/courier-field";
import { api } from "@/lib/api";
import { useFilters, useSearchText } from "@/lib/filters";
import { formObject } from "@/lib/form";
import { formatMoment } from "@/lib/format";
import { merchantPlacesQuery, useMe, useSave } from "@/lib/queries";

/** كل متجر أو تاجر نستلم منه: من يذهب إليه عادة، ومتى أرسل آخر مرة */
export function PlacesPage() {
  const me = useMe();
  const search = useSearchText();
  const [filters, setFilters] = useFilters("lacks", "branchId");
  const query = useInfiniteQuery({
    ...merchantPlacesQuery({ ...filters, q: search.settled }),
    placeholderData: keepPreviousData,
  });
  const places = query.data?.pages.flatMap((page) => page.items) ?? [];
  const [choosing, setChoosing] = useState<MerchantPlaceRow>();
  const chooses = can(me, "merchants.write") || can(me, "couriers.supervise");
  return (
    <Page
      title="أماكن الاستلام"
      download={{ name: "merchant-places", filters: { ...filters, q: search.settled } }}
    >
      <div className="flex flex-wrap items-center gap-2.5">
        <SearchInput
          label="اسم التاجر أو المتجر أو الهاتف"
          value={search.text}
          onChange={search.setText}
        />
        <BranchFilter value={filters.branchId} onChange={(branchId) => setFilters({ branchId })} />
        <Strip>
          <Toggle pressed={!filters.lacks} onChange={() => setFilters({ lacks: "" })}>
            الكل
          </Toggle>
          {PLACE_LACK_CODES.map((code) => (
            <Toggle
              key={code}
              pressed={filters.lacks === code}
              onChange={() => setFilters({ lacks: code })}
            >
              {PLACE_LACKS[code]}
            </Toggle>
          ))}
        </Strip>
      </div>
      <Panel>
        {places.length > 0 && (
          <Table head={["المكان", "فرع الاستلام", "آخر شحنة", "مندوب الاستلام", ""]}>
            {places.map((place) => (
              <tr key={`${place.merchantId}-${place.storeId}`}>
                <td>
                  <Link href={`/merchants/${place.merchantId}`} className={textLink}>
                    {place.storeName ?? place.merchantName}
                  </Link>
                  <span className="block text-xs text-muted">
                    {place.storeName &&
                      place.storeName !== place.merchantName &&
                      `${place.merchantName}، `}
                    <bdi dir="ltr">{place.phone}</bdi>
                  </span>
                </td>
                <td>{place.branchName}</td>
                <td className="whitespace-nowrap">
                  {place.lastShipmentAt ? (
                    formatMoment(place.lastShipmentAt)
                  ) : (
                    <span className="text-muted">لم يرسل بعد</span>
                  )}
                </td>
                {/* على الهاتف يقولها زر «اختر مندوباً» بجانب الاسم */}
                <td className={place.courierName || !chooses ? undefined : "max-md:hidden"}>
                  {place.courierName ?? <span className="text-muted">بلا مندوب</span>}
                </td>
                <td className="text-end">
                  {chooses && (
                    <Button variant="quiet" onClick={() => setChoosing(place)}>
                      {place.courierId === null ? "اختر مندوباً" : "غيّر المندوب"}
                    </Button>
                  )}
                </td>
              </tr>
            ))}
          </Table>
        )}
        <ListState
          query={query}
          empty={places.length === 0}
          emptyText={
            filters.lacks === "courier" ? "لكل مكان مندوبه." : "لا مكان استلام بهذا الاختيار."
          }
        />
        <LoadMore query={query} />
      </Panel>
      {choosing && <CourierDialog place={choosing} onClose={() => setChoosing(undefined)} />}
    </Page>
  );
}

function CourierDialog({ place, onClose }: { place: MerchantPlaceRow; onClose: () => void }) {
  const { merchantId, storeId, branchId, courierId } = place;
  const save = useSave((body: object) =>
    api(`/merchants/${merchantId}/pickup-courier`, { method: "PUT", body }),
  );
  return (
    <Dialog
      title="مندوب الاستلام"
      description={`${place.storeName ?? place.merchantName}، ${place.branchName}`}
      onClose={onClose}
    >
      <form
        className="grid gap-4"
        onSubmit={(event) =>
          save.mutate(
            { storeId, courierId: formObject(event).courierId || null },
            { onSuccess: onClose },
          )
        }
      >
        <CourierField
          branchId={branchId}
          defaultValue={courierId}
          none="بلا مندوب، ويُسند كل طلب بيد الفرع"
          error={fieldErrors(save.error).courierId}
        />
        <FormActions save={save} label="حفظ المندوب" onCancel={onClose} />
      </form>
    </Dialog>
  );
}
