"use client";

import { BAG_STATUS_LABELS, type Bag, can, counted, placeKey } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { LabelOptions, NamedOptions } from "@/components/choices";
import { Page } from "@/components/page";
import {
  Badge,
  Button,
  Dialog,
  FilterSelect,
  FormActions,
  FormError,
  ListState,
  Panel,
  SearchInput,
  Table,
  Toggle,
  type Tone,
  textLink,
} from "@/components/ui";
import { useStartScan } from "@/features/scan/use-start-scan";
import { BagDialog } from "@/features/trips/bag-dialog";
import { useTripScope } from "@/features/trips/trip-scope";
import { api } from "@/lib/api";
import { useFilters } from "@/lib/filters";
import { formatMoment, formatNumber } from "@/lib/format";
import { branchesQuery, useMe, useSave } from "@/lib/queries";
import { worksAt } from "@/lib/work";
import { bagsQuery } from "@/lib/work-queries";

const TONES: Record<Bag["status"], Tone> = {
  open: "warn",
  sealed: "brand",
  on_trip: "brand",
  opened: "good",
};
const plain = (s: string) => placeKey(s.toLowerCase().replace(/[ـً-ٰٟ]/g, ""));

export default function BagsPage() {
  const { me, scope, allowed } = useTripScope();
  const [filters, setFilters] = useFilters("branchId");
  const [changing, transition] = useTransition();
  const own = me.scope === "branch";

  const multi = allowed && !own && can(me, "branches.read");
  const directory = useQuery({
    ...branchesQuery,
    queryKey: [...branchesQuery.queryKey, "bags", scope],
    enabled: multi,
    retry: false,
  });
  const branches =
    multi && directory.isSuccess
      ? directory.data.filter((b) => me.scope === "company" || b.regionId === me.regionId)
      : [];
  const { branchId } = filters;
  const checking = !!branchId && multi && directory.isPending;
  const valid =
    allowed &&
    (!branchId ||
      (own ? String(me.branchId) === branchId : branches.some((b) => String(b.id) === branchId)));
  const base = bagsQuery(branchId);
  const query = useQuery({
    ...base,
    queryKey: [...base.queryKey, scope],
    enabled: valid && !changing,
    retry: false,
    refetchOnMount: "always",
    staleTime: 0,
  });
  const change = (value: string) => transition(() => setFilters({ branchId: value }));
  const ready =
    valid && !changing && query.isSuccess && query.isFetchedAfterMount && !query.isPaused;
  const branch = own ? me.branchId : Number(branchId) || null;
  const bags = ready
    ? query.data.filter((b) => !branch || b.fromBranchId === branch || b.toBranchId === branch)
    : [];
  return (
    <Page
      title="الأكياس"
      description="آخر 200 كيس وارد وصادر"
      {...(ready && bags.length > 0 && { download: { name: "bags", filters } })}
    >
      {multi && (
        <FilterSelect
          label="الفرع"
          value={branchId}
          disabled={changing || directory.isPending}
          onChange={(event) => change(event.target.value)}
        >
          <option value="">كل الفروع</option>
          {branchId && !valid && (
            <option disabled value={branchId}>
              خارج القائمة
            </option>
          )}
          <NamedOptions items={branches} />
        </FilterSelect>
      )}
      {multi && directory.isError && <ListState query={directory} empty emptyText="" />}
      {checking || changing || query.isPaused ? (
        <p role="status">بانتظار تحديث الأكياس…</p>
      ) : !valid ? (
        <Panel className="p-4">
          <p role="alert">الفرع المحدد غير متاح ضمن نطاق عملك.</p>
          {branchId && <Button onClick={() => change("")}>إزالة تصفية الفرع</Button>}
        </Panel>
      ) : (
        <>
          <BagList
            key={JSON.stringify([scope, branchId])}
            bags={bags}
            branch={branch}
            ready={ready}
            paused={!ready || query.isFetching}
          />
          {!ready && (
            <ListState
              query={{ isPending: !query.isError, error: query.error, refetch: query.refetch }}
              empty
              emptyText=""
            />
          )}
        </>
      )}
    </Page>
  );
}

function BagList({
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
              <Table head={["الكيس", "من", "إلى", "الشحنات", "الحالة", "تاريخ الإنشاء", ""]}>
                {rows.map((bag) => {
                  const edit = origin !== null && bag.fromBranchId === origin;
                  return (
                    <tr key={bag.id}>
                      <td className="font-semibold wrap-anywhere">
                        <bdi dir="ltr">{bag.code}</bdi>
                      </td>
                      <td>{bag.fromBranchName}</td>
                      <td>{bag.toBranchName}</td>
                      <td className="tabular-nums">{formatNumber(bag.count)}</td>
                      <td>
                        <Badge tone={TONES[bag.status]}>{BAG_STATUS_LABELS[bag.status]}</Badge>
                      </td>
                      <td className="whitespace-nowrap">{formatMoment(bag.createdAt)}</td>
                      <td>
                        <div className="flex flex-wrap justify-end gap-1">
                          {bag.tripId !== null && (
                            <Link
                              prefetch={false}
                              href={`/trips/${bag.tripId}`}
                              className={textLink}
                            >
                              رحلة {bag.tripId}
                            </Link>
                          )}
                          {edit && bag.status === "open" && (
                            <Button
                              variant="secondary"
                              disabled={blocked}
                              onClick={() => start("bag", bag.id)}
                            >
                              أكمل تعبئته
                            </Button>
                          )}
                          {edit && bag.status === "open" && bag.count > 0 && (
                            <Button
                              variant="quiet"
                              disabled={blocked}
                              onClick={() => start("unbag", bag.id)}
                            >
                              أخرج منه شحنة
                            </Button>
                          )}
                          {edit && bag.status === "sealed" && (
                            <Button
                              variant="quiet"
                              disabled={blocked}
                              onClick={() => {
                                unseal.reset();
                                setConfirm(bag.id);
                              }}
                            >
                              افتحه للتعديل
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </Table>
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
