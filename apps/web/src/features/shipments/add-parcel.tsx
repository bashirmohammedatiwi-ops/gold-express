"use client";

import { can, noMoreParcels, type Shipment } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { PackagePlus } from "lucide-react";
import dynamic from "next/dynamic";
import { useState } from "react";
import { Button, Opening } from "@/components/ui";
import { api } from "@/lib/api";
import { goodsAskedQuery, useMe } from "@/lib/queries";
import { type GoodsPhoto, GoodsPhotos } from "./goods-photos";
import { LabelsLink } from "./labels-link";

const AddParcelDialog = dynamic(
  () => import("./add-parcel-dialog").then((module) => module.AddParcelDialog),
  { loading: Opening },
);

/** لا يظهر بعد أن نستلمها: الطرد الجديد عندها زيارة أخرى بأجرتها */
export function AddParcel({ shipment }: { shipment: Shipment }) {
  const [isOpen, setOpen] = useState(false);
  const mayAdd = can(useMe(), "shipments.write") && shipment.editable === "all";
  // النافذة تبقى بعد الحفظ لطباعة الملصقات، ولو صار الطلب عشرة
  if (!isOpen && (!mayAdd || noMoreParcels(shipment))) return null;
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        <PackagePlus aria-hidden className="size-4.5" />
        أضف طرداً
      </Button>
      {isOpen && <Adding shipment={shipment} onClose={() => setOpen(false)} />}
    </>
  );
}

function Adding({ shipment, onClose }: { shipment: Shipment; onClose: () => void }) {
  const { number, merchantId, storeId } = shipment;
  const [no] = useState(() => (shipment.parcel?.of ?? 1) + 1);
  const asked = useQuery(goodsAskedQuery(merchantId, storeId)).data;
  const [photos, setPhotos] = useState<GoodsPhoto[]>([]);
  return (
    <AddParcelDialog
      no={no}
      asked={asked}
      send={(body) =>
        api<Shipment>(`/shipments/${number}/parcels`, {
          ...{ method: "POST", body: { ...body, photoIds: photos.map(({ id }) => id) } },
        })
      }
      photos={({ error }) =>
        asked && <GoodsPhotos {...{ merchantId, photos, asked, error }} onChange={setPhotos} />
      }
      print={(numbers) => <LabelsLink numbers={numbers}>اطبع الملصقات</LabelsLink>}
      onClose={onClose}
    />
  );
}
