"use client";

import { parcelText } from "@dahab/shared";
import { useInfiniteQuery } from "@tanstack/react-query";
import { ScanBarcode } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button, Dialog, ListState, LoadMore, TextField } from "@/components/ui";
import { CameraScan } from "@/features/scan/camera-scan";
import { ordersQuery } from "./queries";
import { whereIs } from "./where";

export function LabelFinder({ storeId }: { storeId: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        <ScanBarcode aria-hidden className="size-5" /> اقرأ ملصقاً
      </Button>
      {open && <ReadLabel storeId={storeId} onClose={() => setOpen(false)} />}
    </>
  );
}

/** قارئ USB يكتب الرقم ثم Enter. لا نعامل الاسم أو الهاتف كرمز ولا نغيّر تصفية القائمة. */
function ReadLabel({ storeId, onClose }: { storeId: string; onClose: () => void }) {
  const [written, setWritten] = useState("");
  const [code, setCode] = useState("");
  const tooLong = written.trim().length > 120;
  return (
    <Dialog
      title="قراءة الملصق"
      description={
        storeId ? "البحث في كل طلبات المتجر المختار." : "البحث في كل طلبات المتاجر المتاحة لك."
      }
      onClose={onClose}
    >
      <form
        data-instant
        className="flex items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (!tooLong) setCode(written.trim());
          event.currentTarget.querySelector("input")?.select();
        }}
      >
        <div className="min-w-0 flex-1">
          <TextField
            label="رقم الملصق أو الوصل"
            dir="ltr"
            value={written}
            autoComplete="off"
            placeholder="امسح الرمز أو اكتبه"
            onChange={(event) => {
              setWritten(event.target.value);
              setCode("");
            }}
          />
        </div>
        <Button type="submit" disabled={!written.trim() || tooLong}>
          ابحث
        </Button>
      </form>
      <CameraScan
        className="mt-3 max-w-none"
        onScan={(seen) => {
          setWritten(seen);
          setCode(seen);
        }}
      />
      {tooLong && <p role="alert">الرمز أطول من 120 حرفاً. تأكد من رقم الملصق أو الوصل.</p>}
      {code && <Matches key={code} code={code} storeId={storeId} />}
    </Dialog>
  );
}

function Matches({ code, storeId }: { code: string; storeId: string }) {
  const router = useRouter();
  const query = useInfiniteQuery({
    ...ordersQuery({ code, storeId }),
    gcTime: 0,
    refetchInterval: false,
    refetchOnWindowFocus: false,
  });
  const orders = query.data?.pages.flatMap((page) => page.items) ?? [];
  const only = orders.length === 1 && !query.hasNextPage ? orders[0]?.number : undefined;
  useEffect(() => {
    if (only && query.isFetchedAfterMount && !query.isFetching && !query.error)
      router.push(`/orders/${only}`);
  }, [only, query.isFetchedAfterMount, query.isFetching, query.error, router]);
  return (
    <div className="mt-3" aria-live="polite">
      <ListState
        query={query}
        empty={!orders.length}
        emptyText="ماكو طلب بهذا الرقم ضمن المتاجر المختارة."
      />
      {orders.length > 0 && !only && (
        <>
          <p className="mb-2 font-semibold">الرقم يخص أكثر من طلب. اختر الطلب المطلوب.</p>
          <ul className="divide-y divide-line">
            {orders.map((order) => (
              <li key={order.number}>
                <Link
                  className="block rounded-field p-3 hover:bg-sand"
                  href={`/orders/${order.number}`}
                >
                  <span className="flex flex-wrap justify-between gap-1 font-semibold text-link">
                    <bdi>{order.recipientName ?? order.recipientPhone}</bdi>
                    <bdi>{order.number}</bdi>
                  </span>
                  <span className="text-sm text-muted">
                    {[order.storeName, order.parcel && parcelText(order.parcel), whereIs(order)]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <LoadMore query={query} />
        </>
      )}
    </div>
  );
}
