"use client";

import { BAG_STATUS_LABELS, type Bag, counted, placeKey } from "@dahab/shared";
import { Plus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { LabelOptions } from "@/components/choices";
import {
  Button,
  Dialog,
  FilterSelect,
  FormActions,
  FormError,
  Panel,
  SearchInput,
  Toggle,
} from "@/components/ui";
import { useStartScan } from "@/features/scan/use-start-scan";
import { api } from "@/lib/api";
import { formatNumber } from "@/lib/format";
import { useMe, useSave } from "@/lib/queries";
import { worksAt } from "@/lib/work";
import { BagDialog } from "./bag-dialog";
import { BagTable } from "./bag-table";

const plain = (s: string) => placeKey(s.toLowerCase().replace(/[ـً-ٰٟ]/g, ""));

/** بحث وتصفية داخل الأكياس المحمّلة، وبدء تعبئة كيس أو فتحه */
export function BagList({
  bags,
  branch,
  paused,
  ready,
}: {
  ready: boolean;
  bags: Bag[];
  branch: number | null;
  paused: boolean;
}) {
  const me = useMe();
  const origin =
    me.branchId !== null &&
    worksAt(me, me.branchId, "shipments.store") &&
    (!branch || branch === me.branchId)
      ? me.branchId
      : null;
  const [adding, setAdding] = useState(false);
  const [confirm, setConfirm] = useState<number>();
  const [text, setText] = useState("");
  const [status, setStatus] = useState("");
  const [direction, setDirection] = useState("all");
  const scan = useStartScan("/bags");
  const unseal = useSave((id: number) => api(`/bags/${id}/unseal`, { method: "POST" }));
  const locked = useRef(false);
  useEffect(() => {
    if (scan.error) locked.current = false;
  }, [scan.error]);
  const busy = scan.isPending || unseal.isPending;
  const blocked = paused || busy;
  const start = (kind: "bag" | "unbag", bagId: number) => {
    if (origin === null || locked.current || busy) return;
    locked.current = true;
    scan.start({ kind, branchId: origin, bagId });
  };
  const term = plain(text);
  const matched = bags.filter(
    (b) =>
      (!status || b.status === status) &&
      (!term ||
        plain([b.code, b.fromBranchName, b.toBranchName, b.tripId].join(" ")).includes(term)),
  );
  const outgoing = matched.filter((b) => b.fromBranchId === branch);
  const incoming = matched.filter((b) => b.toBranchId === branch);
  const rows = direction === "out" ? outgoing : direction === "in" ? incoming : matched;
  const selected = rows.find(
    (b) => b.id === confirm && b.status === "sealed" && b.fromBranchId === origin,
  );
  const filtered = text || status || direction !== "all";
  return (
    <>
      {ready && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <SearchInput label="رقم الكيس أو الرحلة أو اسم الفرع" value={text} onChange={setText} />
            <FilterSelect
              label="حالة الكيس"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
            >
              <option value="">كل الحالات</option>
              <LabelOptions labels={BAG_STATUS_LABELS} />
            </FilterSelect>
            {filtered && (
              <Button
                variant="quiet"
                onClick={() => {
                  setText("");
                  setStatus("");
                  setDirection("all");
                }}
              >
                مسح التصفية
              </Button>
            )}
            {origin !== null && (
              <Button className="lg:ms-auto" disabled={blocked} onClick={() => setAdding(true)}>
                <Plus aria-hidden className="size-4" />
                كيس جديد
              </Button>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {branch !== null && (
              <>
                <Toggle pressed={direction === "all"} onChange={() => setDirection("all")}>
                  الكل {formatNumber(matched.length)}
                </Toggle>
                <Toggle pressed={direction === "out"} onChange={() => setDirection("out")}>
                  صادر {formatNumber(outgoing.length)}
                </Toggle>
                <Toggle pressed={direction === "in"} onChange={() => setDirection("in")}>
                  وارد {formatNumber(incoming.length)}
                </Toggle>
              </>
            )}
            {rows.length > 0 && (
              <span role="status" className="text-sm text-muted lg:ms-auto">
                في الأكياس المعروضة{" "}
                {counted(
                  rows.reduce((sum, bag) => sum + bag.count, 0),
                  "shipment",
                )}
              </span>
            )}
          </div>
          {filtered && (
            <p className="text-sm text-muted">
              البحث والتصفية داخل الأكياس المحمّلة. التنزيل يشمل آخر 200 كيس ضمن نطاق الفرع.
            </p>
          )}
          <FormError error={scan.error} />
          <Panel>
            {rows.length ? (
              <BagTable
                bags={rows}
                origin={origin}
                blocked={blocked}
                onScan={start}
                onUnseal={(id) => {
                  unseal.reset();
                  setConfirm(id);
                }}
              />
            ) : (
              <p role="status" className="p-5">
                {filtered
                  ? "لا توجد أكياس تطابق التصفية."
                  : "لا توجد أكياس الآن. الكيس يُمسح مرة واحدة بدل كل شحنة فيه."}
              </p>
            )}
          </Panel>
        </>
      )}
      {adding && origin !== null && (
        <BagDialog
          paused={blocked}
          fromBranchId={origin}
          onOpened={(id) => start("bag", id)}
          onClose={() => setAdding(false)}
        />
      )}
      {selected && (
        <Dialog
          title={`فتح الكيس ${selected.code} للتعديل`}
          description={`إلى ${selected.toBranchName}، عدد الشحنات ${selected.count}. أغلقه مجدداً قبل التحميل.`}
          dismissable={!busy}
          onClose={() => setConfirm(undefined)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (blocked || locked.current) return;
              locked.current = true;
              unseal.mutate(selected.id, {
                onSuccess: () => setConfirm(undefined),
                onSettled: () => {
                  locked.current = false;
                },
              });
            }}
          >
            <FormActions
              save={unseal}
              disabled={blocked}
              label="تأكيد الفتح"
              {...(!busy && { onCancel: () => setConfirm(undefined) })}
            />
          </form>
        </Dialog>
      )}
    </>
  );
}
