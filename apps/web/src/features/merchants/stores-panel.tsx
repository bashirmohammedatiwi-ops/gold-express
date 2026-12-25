"use client";

import { can, type MerchantFile, type Store } from "@dahab/shared";
import { Pencil, Plus } from "lucide-react";
import { useState } from "react";
import { Badge, Button, Panel, PanelTitle, Table } from "@/components/ui";
import { useMe } from "@/lib/queries";
import { StoreDialog } from "./store-dialog";

/** متاجر التاجر. من له متاجر يختار واحداً منها لكل شحنة */
export function StoresPanel({ merchant }: { merchant: MerchantFile }) {
  const canWrite = can(useMe(), "merchants.write");
  const [open, setOpen] = useState<Store | "new">();
  return (
    <Panel>
      <PanelTitle
        aside={
          canWrite && (
            <Button variant="secondary" onClick={() => setOpen("new")}>
              <Plus aria-hidden className="size-4" />
              متجر جديد
            </Button>
          )
        }
      >
        متاجره
      </PanelTitle>
      {merchant.stores.length === 0 ? (
        <p className="p-5 text-muted">
          لا متاجر منفصلة، فكل شحناته باسمه. أضف متجراً إذا كان له أكثر من مكان أو سعر.
        </p>
      ) : (
        <Table head={["المتجر", "فرع الاستلام", "العنوان", "الحالة", ""]}>
          {merchant.stores.map((store) => (
            <tr key={store.id}>
              <td className="font-semibold">{store.name}</td>
              <td>{store.branchName}</td>
              <td>{store.address ?? <span className="text-muted">غير مكتوب</span>}</td>
              <td>
                <Badge tone={store.isActive ? "good" : "bad"}>
                  {store.isActive ? "فعال" : "متوقف"}
                </Badge>
              </td>
              <td className="text-end">
                {canWrite && (
                  <Button
                    variant="quiet"
                    aria-label={`تعديل ${store.name}`}
                    onClick={() => setOpen(store)}
                  >
                    <Pencil aria-hidden className="size-4" />
                  </Button>
                )}
              </td>
            </tr>
          ))}
        </Table>
      )}
      {open && (
        <StoreDialog
          merchant={merchant}
          store={open === "new" ? null : open}
          onClose={() => setOpen(undefined)}
        />
      )}
    </Panel>
  );
}
