"use client";

import {
  type BranchClosing,
  CLOSING_REASONS,
  type ClosingItem,
  type ClosingReason,
  LISTED_REASONS,
  type ListedReason,
} from "@dahab/shared";
import { keepPreviousData, queryOptions, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Page } from "@/components/page";
import {
  Button,
  Dialog,
  FormActions,
  FormError,
  fieldErrors,
  Headline,
  ListState,
  Pages,
  Panel,
  PanelTitle,
  Row,
  Rows,
  TextArea,
} from "@/components/ui";
import { api, queryString } from "@/lib/api";
import { useFilters } from "@/lib/filters";
import { formObject } from "@/lib/form";
import { formatNumber } from "@/lib/format";
import { branchesQuery, useSave } from "@/lib/queries";

/** تنزل الشاشة إليها بعد فتحها، فهي تحت كل الأسباب */
const LIST = "listed";
/** كما في السيرفر: PAGE */
const PAGE_SIZE = 50;

const closingQuery = (id: number) =>
  queryOptions({
    queryKey: ["branch-closing", id],
    queryFn: () => api<BranchClosing>(`/branches/${id}/closing`),
  });
const itemsQuery = (id: number, reason: ListedReason, page: number) =>
  queryOptions({
    queryKey: ["branch-closing", id, reason, page],
    queryFn: () =>
      api<{ items: ClosingItem[]; count: number }>(
        `/branches/${id}/closing-items${queryString({ reason, page })}`,
      ),
    placeholderData: keepPreviousData,
  });

/** الشحنات في قائمتها بالفلاتر التي عدّتها، والبقية في هذه الشاشة نفسها */
const listOf = (reason: ClosingReason, id: number): string => {
  if (reason === "shipments") return `/shipments?branchId=${id}&open=true`;
  if (reason === "passing") return `/shipments?atBranchId=${id}&open=true`;
  return `/branches/${id}/close?reason=${reason}#${LIST}`;
};
/** أين يُحل كل سطر */
const placeOf: Record<ListedReason, (key: string, branchId: number) => string> = {
  trips: (key) => `/trips/${key}`,
  courier_shipments: (key) => `/couriers/${key}`,
  courier_cash: (key) => `/couriers/${key}`,
  transfers: (key) => `/remit/${key}`,
  payouts: (key) => `/payouts?id=${key}`,
  boxes: (_, branchId) => `/money?branchId=${branchId}`,
  merchants: (key) => `/merchants/${key}/money`,
  cases: (key) => `/cases/${key}`,
};

/** ما يمنع إغلاق الفرع، وكل رقم يفتح ما عدّه. لا يظهر زر الإغلاق قبل أن ينتهي كله */
export function BranchClose({ branchId }: { branchId: number }) {
  const [filters] = useFilters("reason");
  const query = useQuery(closingQuery(branchId));
  const branch = useQuery(branchesQuery).data?.find(({ id }) => id === branchId);
  const listed = LISTED_REASONS.find((one) => one === filters.reason);
  const { data } = query;
  return (
    <Page
      title={`إغلاق ${branch?.name ?? "الفرع"}`}
      description="لا يُغلق فرع وفيه نقد أو شحنة أو عمل لم ينتهِ، فبعد إغلاقه لا يبقى فيه من يكمله."
      back={{ href: `/branches/${branchId}`, label: "رجوع إلى الفرع" }}
      download={{ name: "branch-closing", filters: { branchId } }}
      header={data && <ClosingHeadline data={data} branchId={branchId} />}
    >
      {data ? (
        <div className="grid items-start gap-4.5 xl:grid-cols-[1.6fr_1fr]">
          <div className="grid min-w-0 gap-4.5">
            {data.reasons.length > 0 && (
              <Blocking data={data} branchId={branchId} chosen={listed} />
            )}
            {data.isActive && data.reasons.length === 0 && (
              <Ready branchId={branchId} name={branch?.name ?? "الفرع"} />
            )}
            {!data.isActive && <Closed branchId={branchId} />}
            {listed && data.reasons.some(({ reason }) => reason === listed) && (
              <div id={LIST} className="scroll-mt-4">
                <Listed key={listed} branchId={branchId} reason={listed} />
              </div>
            )}
          </div>
          {data.isActive && <Afterwards data={data} />}
        </div>
      ) : (
        <Panel>
          <ListState query={query} empty={false} emptyText="" />
        </Panel>
      )}
    </Page>
  );
}

function ClosingHeadline({ data, branchId }: { data: BranchClosing; branchId: number }) {
  const { reasons, isActive, staff, merchants } = data;
  const blocked = reasons.length > 0;
  return (
    <Headline
      value={isActive ? (blocked ? formatNumber(reasons.length) : "جاهز") : "مغلق"}
      label={
        isActive
          ? blocked
            ? "مما يلي يمنع إغلاقه"
            : "لا شيء فيه يمنع إغلاقه"
          : "لا يدخل موظفوه، ولا تُسجل شحنة منه أو إليه"
      }
      figures={[
        {
          label: "موظفوه",
          value: formatNumber(staff),
          href: `/users?branchId=${branchId}&status=active`,
        },
        {
          label: "تجاره",
          value: formatNumber(merchants),
          href: `/merchants?branchId=${branchId}&status=active`,
        },
      ]}
    />
  );
}

function Blocking({
  data,
  branchId,
  chosen,
}: {
  data: BranchClosing;
  branchId: number;
  chosen: ListedReason | undefined;
}) {
  return (
    <Panel>
      <PanelTitle>ما يمنع الإغلاق</PanelTitle>
      <Rows>
        {data.reasons.map(({ reason, count, amount }) => (
          <Row
            key={reason}
            href={listOf(reason, branchId)}
            title={
              <span className={reason === chosen ? "text-link" : undefined}>
                {CLOSING_REASONS[reason].label}
              </span>
            }
            detail={CLOSING_REASONS[reason].how}
            aside={
              <span className="text-end">
                <b className="figure block text-xl">{formatNumber(count)}</b>
                {amount !== null && (
                  <span className="block text-xs text-muted">{`${formatNumber(amount)} د.ع`}</span>
                )}
              </span>
            }
          />
        ))}
      </Rows>
    </Panel>
  );
}

function Listed({ branchId, reason }: { branchId: number; reason: ListedReason }) {
  const [page, setPage] = useState(1);
  const query = useQuery(itemsQuery(branchId, reason, page));
  const { items = [], count = 0 } = query.data ?? {};
  return (
    <Panel>
      <PanelTitle>{CLOSING_REASONS[reason].label}</PanelTitle>
      <Rows>
        {items.map(({ key, title, detail, amount }) => (
          <Row
            key={key}
            href={placeOf[reason](key, branchId)}
            title={title}
            detail={detail}
            aside={
              amount !== null && (
                <b className="whitespace-nowrap">{`${formatNumber(amount)} د.ع`}</b>
              )
            }
          />
        ))}
      </Rows>
      <ListState query={query} empty={items.length === 0} emptyText="انتهى كله." />
      {count > PAGE_SIZE && <Pages page={page} size={PAGE_SIZE} total={count} onChange={setPage} />}
    </Panel>
  );
}

function Ready({ branchId, name }: { branchId: number; name: string }) {
  const [isClosing, setClosing] = useState(false);
  return (
    <Panel className="flex flex-wrap items-center justify-between gap-4 p-5">
      <p className="min-w-0 flex-1 basis-60">
        سُلّمت شحناته وورّد نقده ودُفع لتجاره. قبل الإغلاق انقل مناطقه وتجاره إلى فرع آخر، فمناطق الفرع
        المغلق لا يُرسل إليها.
      </p>
      <Button variant="danger" onClick={() => setClosing(true)}>
        أغلق الفرع
      </Button>
      {isClosing && (
        <CloseDialog branchId={branchId} name={name} onClose={() => setClosing(false)} />
      )}
    </Panel>
  );
}

function CloseDialog({
  branchId,
  name,
  onClose,
}: {
  branchId: number;
  name: string;
  onClose: () => void;
}) {
  const save = useSave((closeReason: string | undefined) =>
    api(`/branches/${branchId}`, { method: "PATCH", body: { isActive: false, closeReason } }),
  );
  return (
    <Dialog
      title={`هل تغلق ${name}؟`}
      description="يخرج موظفوه من النظام فوراً. وتستطيع أن تعيد فتحه من هذه الشاشة."
      onClose={onClose}
    >
      <form
        onSubmit={(event) => save.mutate(formObject(event).closeReason, { onSuccess: onClose })}
        className="grid gap-4"
      >
        <TextArea
          label="لماذا يُغلق؟"
          name="closeReason"
          maxLength={200}
          required
          error={fieldErrors(save.error).closeReason}
        />
        <FormActions save={save} label="أغلق الفرع" onCancel={onClose} />
      </form>
    </Dialog>
  );
}

function Closed({ branchId }: { branchId: number }) {
  const open = useSave(() =>
    api(`/branches/${branchId}`, { method: "PATCH", body: { isActive: true } }),
  );
  return (
    <Panel className="flex flex-wrap items-center justify-between gap-4 p-5">
      <p className="min-w-0 flex-1 basis-60">
        إذا عاد للعمل فافتحه: يدخل موظفوه بحساباتهم نفسها، وتعود مناطقه وتجاره كما كانوا.
      </p>
      <Button busy={open.isPending} onClick={() => open.mutate(undefined)}>
        أعد فتح الفرع
      </Button>
      <FormError error={open.error} />
    </Panel>
  );
}

const Afterwards = ({ data: { staff, merchants } }: { data: BranchClosing }) => (
  <Panel className="bg-sand!">
    <PanelTitle>ما يحدث بعد الإغلاق</PanelTitle>
    <Rows>
      <Row
        title="يخرج موظفوه من النظام"
        detail={staff > 0 ? "فوراً. من يعمل في فرع آخر انقل حسابه أولاً" : "لا موظفين فيه الآن"}
      />
      <Row
        title="لا تُسجل شحنة منه أو إليه"
        detail={merchants > 0 ? "وتجاره يرون أن فرعهم لا يستقبل" : "لا تجار فيه الآن"}
      />
      <Row title="يبقى كل ما سُجل فيه" detail="شحناته وحساباته وسجله كما هي، تُفتح وتُطبع" />
    </Rows>
  </Panel>
);
