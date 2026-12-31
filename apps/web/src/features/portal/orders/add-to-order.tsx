"use client";

import { noMoreParcels, type OwnShipment, PHOTO_LIMITS } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { PackagePlus } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui";
import { AddParcelDialog } from "@/features/shipments/add-parcel-dialog";
import { send } from "../api";
import { PhotoPicker, usePickedPhotos } from "../photos/photo-picker";
import { PrintLabels } from "./print-labels";
import { ownGoodsAskedQuery } from "./queries";

const isNew = ({ mayEdit }: OwnShipment) => (mayEdit ? "new" : "picked_up");

/** نسي طرداً: يزيده على طلب ما زال عنده، بلا أجرة ثانية */
export function AddToOrder({ order }: { order: OwnShipment }) {
  const [isOpen, setOpen] = useState(false);
  if (!isOpen && noMoreParcels({ ...order, status: isNew(order) })) return null;
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        <PackagePlus aria-hidden className="size-4.5" />
        أضف طرداً
      </Button>
      {isOpen && <Adding order={order} onClose={() => setOpen(false)} />}
    </>
  );
}

function Adding({ order, onClose }: { order: OwnShipment; onClose: () => void }) {
  const [no] = useState(() => (order.parcel?.of ?? 1) + 1);
  const asked = useQuery(ownGoodsAskedQuery(order.storeId)).data;
  const picked = usePickedPhotos();
  return (
    <AddParcelDialog
      isOwn
      no={no}
      asked={asked}
      send={(body) =>
        send<OwnShipment>(`/shipments/${order.number}/parcels`, { ...body, photoIds: picked.ids })
      }
      photos={({ isNeeded, error }) => (
        <div>
          <PhotoPicker
            picked={picked}
            label={`صورة البضاعة${isNeeded ? "" : " (اختياري)"}`}
            most={PHOTO_LIMITS.perParcel}
          />
          {error && (
            <p role="alert" className="mt-2 text-sm text-bad">
              {error}
            </p>
          )}
        </div>
      )}
      print={(numbers) => (
        <PrintLabels numbers={numbers} variant="gold">
          اطبع الملصقات
        </PrintLabels>
      )}
      onClose={onClose}
    />
  );
}
