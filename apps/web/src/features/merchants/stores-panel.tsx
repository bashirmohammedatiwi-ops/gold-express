"use client";

import { can, type MerchantFile, type Store, simplify } from "@dahab/shared";
import { Pencil, Plus } from "lucide-react";
import { useState } from "react";
import { Badge, Button, Panel, PanelTitle, SearchInput, Table } from "@/components/ui";
import { formatNumber } from "@/lib/format";
import { useMe } from "@/lib/queries";
import { StoreDialog } from "./store-dialog";

/** ما يظهر قبل الضغط: بعده فريقه وأسعاره، فلا يدفنهما من له أربعون متجراً */
const FEW = 8;
/** «رقم 2» قبل «رقم 10» */
const byName = new Intl.Collator("ar", { numeric: true });

/** متاجر التاجر. من له متاجر يختار واحداً منها لكل شحنة */
export function StoresPanel({ merchant }: { merchant: MerchantFile }) {
  const canWrite = can(useMe(), "merchants.write");
  const [open, setOpen] = useState<Store | "new">();
  const [text, setText] = useState("");
  const [isAll, setAll] = useState(false);
  const isLong = merchant.stores.length > FEW;
  const term = simplify(text);
  const found = merchant.stores
    .filter((store) => !term || simplify(store.name).includes(term))
    .sort((a, b) => byName.compare(a.name, b.name));
  const shown = isAll || term ? found : found.slice(0, FEW);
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
        متاجره{isLong && ` (${formatNumber(merchant.stores.length)})`}
      </PanelTitle>
      {isLong && (
        <div className="px-5 pb-3">
          <SearchInput label="ابحث عن متجر باسمه" value={text} onChange={setText} />
        </div>
      )}
      {merchant.stores.length === 0 ? (
        <p className="p-5 text-muted">
          لا متاجر منفصلة، فكل شحناته باسمه. أضف متجراً إذا كان له أكثر من مكان أو سعر.
        </p>
      ) : (
        <Table head={["المتجر", "فرع الاستلام", "العنوان", "الحالة", ""]}>
          {shown.map((store) => (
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
      {isLong && term && !found.length && <p className="p-5 text-muted">لا متجر بهذا الاسم.</p>}
      {shown.length < found.length && (
        <div className="border-t border-line p-3">
          <Button variant="quiet" onClick={() => setAll(true)}>
            اعرض كل متاجره، وبقي {formatNumber(found.length - shown.length)}
          </Button>
        </div>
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
