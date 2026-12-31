import {
  type SettlementLine,
  type SettlementStatement,
  TRANSFER_KIND_LABELS,
  toLatinDigits,
} from "@dahab/shared";
import type { UseQueryResult } from "@tanstack/react-query";
import { useState } from "react";
import { PaperLink } from "@/components/paper-link";
import { Trail } from "@/components/trail";
import { Badge, FilterSelect, ListState, Panel, SearchInput, Table } from "@/components/ui";
import { amountText, formatMoment, formatNumber } from "@/lib/format";

import { extraReceived, reconcile, type TransferReview } from "./settlement-review";

type Sides = SettlementStatement["items"][number]["branch"];

/** المدين ما دخل صندوق الطرف، والدائن ما خرج منه */
const Side = ({ sides, side }: { sides: Sides; side: "debit" | "credit" }) =>
  sides === null ? (
    <td className="text-muted">{side === "debit" ? null : amountText(null)}</td>
  ) : (
    <td className="tabular-nums">{sides[side] === 0 ? null : formatNumber(sides[side])}</td>
  );

/** كشف فرع مع الإدارة: كل نقل بمدينه ودائنه عند الطرفين، والرصيد بعده */
export function BranchStatement({
  query,
  back,
  review,
  onReview,
}: {
  query: UseQueryResult<SettlementStatement>;
  back?: string;
  review: TransferReview;
  onReview: (choice: TransferReview) => void;
}) {
  const { data } = query;
  const [search, setSearch] = useState("");
  const [direction, setDirection] = useState("all");
  const term = toLatinDigits(search.trim()).toLowerCase();
  const items = data?.items ?? [];
  const transfers = items.filter(
    (line) =>
      (direction === "all" || line.kind === direction) &&
      [String(line.transferId), line.senderName, line.receiverName].some(
        (value) => value && toLatinDigits(value).toLowerCase().includes(term),
      ),
  );
  const groups = {
    all: transfers,
    sent: transfers.filter((line) => !line.receivedAt),
    missing: transfers.filter((line) => line.missing > 0),
    extra: transfers.filter((line) => extraReceived(line) > 0),
  };
  const shown = groups[review];
  const choices = [
    ["all", "الكل"],
    ["sent", "في الطريق"],
    ["missing", "وصل ناقصاً"],
    ["extra", "وصل زائداً"],
  ] as const;
  const filtered = term || review !== "all" || direction !== "all";
  const selected = reconcile(shown);
  return (
    <>
      {back && data && <Trail steps={[["كل الفروع", back]]}>{data.branchName}</Trail>}
      {items.length > 0 && (
        <div className="grid gap-3 empty:hidden lg:grid-cols-2">
          {(["remit", "fund"] as const).map((kind) => {
            const lines = items.filter((line) => line.kind === kind);
            return needsReview(lines) && <DirectionSummary key={kind} kind={kind} lines={lines} />;
          })}
        </div>
      )}
      <Panel>
        {items.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 p-4">
            <div className="flex flex-wrap items-center gap-1 rounded-control bg-sand p-1">
              {choices.map(([key, label]) => (
                <button
                  type="button"
                  key={key}
                  aria-pressed={review === key}
                  onClick={() => onReview(key)}
                  className="flex min-h-11 items-center gap-1.5 rounded-field px-2 text-xs font-semibold text-muted aria-pressed:bg-panel aria-pressed:text-link aria-pressed:shadow-sm sm:px-4"
                >
                  {label}
                  <span className="tabular-nums">{formatNumber(groups[key].length)}</span>
                </button>
              ))}
            </div>
            <FilterSelect
              label="اتجاه النقل"
              value={direction}
              onChange={(event) => setDirection(event.target.value)}
            >
              <option value="all">الاتجاهان</option>
              <option value="remit">{TRANSFER_KIND_LABELS.remit}</option>
              <option value="fund">{TRANSFER_KIND_LABELS.fund}</option>
            </FilterSelect>
            <SearchInput
              label="رقم النقل أو اسم المرسل أو المستلم"
              value={search}
              onChange={setSearch}
            />
          </div>
        )}
        {items.length > 0 && filtered && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-2 text-xs text-muted">
            <span aria-live="polite">
              {shown.length > 0 ? (
                <>
                  المعروض {formatNumber(shown.length)} من {formatNumber(items.length)}
                  <strong className="block text-sm text-ink">
                    في الطريق {amountText(selected.inTransit)} · نقص{" "}
                    {formatNumber(selected.missing)} · زيادة {formatNumber(selected.extra)}
                  </strong>
                </>
              ) : (
                <strong className="block text-ink">لا نقل يطابق التصفية.</strong>
              )}
              الملخص والأرصدة والتنزيل للكشف الكامل.
            </span>
            <button
              type="button"
              className="min-h-11 font-bold text-link"
              onClick={() => {
                setSearch("");
                setDirection("all");
                onReview("all");
              }}
            >
              عرض الكل
            </button>
          </div>
        )}
        {shown.length > 0 && (
          <Table
            head={[
              "النقل",
              "أُرسل",
              "استُلم",
              "الفرع، مدين",
              "الفرع، دائن",
              "الإدارة، مدين",
              "الإدارة، دائن",
              "الرصيد بعده",
            ]}
          >
            {shown.map((line) => (
              <tr key={line.transferId} className={line.missing > 0 ? "bg-bad-wash/40" : undefined}>
                <td className="min-w-36">
                  <PaperLink paper={{ kind: "transfer", id: String(line.transferId) }}>
                    {TRANSFER_KIND_LABELS[line.kind]}
                  </PaperLink>
                  <span className="block text-xs text-muted">رقم {line.transferId}</span>
                </td>
                <When at={line.sentAt} by={line.senderName} />
                {line.receivedAt ? (
                  <When
                    at={line.receivedAt}
                    by={line.receiverName}
                    missing={line.missing}
                    extra={extraReceived(line)}
                  />
                ) : (
                  <td>
                    <Badge tone="warn">في الطريق</Badge>
                  </td>
                )}
                <Side sides={line.branch} side="debit" />
                <Side sides={line.branch} side="credit" />
                <Side sides={line.office} side="debit" />
                <Side sides={line.office} side="credit" />
                <td className="font-bold tabular-nums">{amountText(line.balance)}</td>
              </tr>
            ))}
          </Table>
        )}
        <ListState
          query={query}
          empty={data?.items.length === 0}
          emptyText="لا توريد ولا تمويل لهذا الفرع في هذه الأيام."
        />
      </Panel>
    </>
  );
}

const When = ({
  at,
  by,
  missing = 0,
  extra = 0,
}: {
  at: string;
  by: string | null;
  missing?: number;
  extra?: number;
}) => (
  <td>
    <span className="whitespace-nowrap">{formatMoment(at)}</span>
    <span className="block text-xs text-muted">{by}</span>
    {extra > 0 && (
      <span className="block text-xs font-semibold text-gold-text">زائد {formatNumber(extra)}</span>
    )}
    {missing > 0 && (
      <span className="block text-xs font-semibold text-bad">ناقص {formatNumber(missing)}</span>
    )}
  </td>
);

/** ما وصل كله ولا فرق فيه تكفيه أرقام أعلى الشاشة. والملخص لما ينتظر أو نقص أو زاد أو لم يُعدّ */
function needsReview(lines: SettlementLine[]) {
  if (lines.length === 0) return false;
  const { inTransit, missing, extra, consistent } = reconcile(lines);
  return !consistent || inTransit !== 0 || missing > 0 || extra > 0;
}

/** تطابق القيود لا يعني وصول النقد أو حسم الفرق. */
function DirectionSummary({
  kind,
  lines,
}: {
  kind: SettlementLine["kind"];
  lines: SettlementLine[];
}) {
  const { sent, arrived, inTransit, missing, extra, consistent } = reconcile(lines);
  const figures = [
    ["أُرسل", sent],
    ["استُلم", arrived],
    ["في الطريق", inTransit],
    ["نقص عند الاستلام", missing],
    ["زيادة عند الاستلام", extra],
  ] as const;
  return (
    <Panel className="p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base">
          {TRANSFER_KIND_LABELS[kind]}{" "}
          <span className="text-xs font-normal text-muted">
            · {formatNumber(lines.length)} نقل · د.ع
          </span>
        </h2>
        {consistent === null ? (
          <Badge tone="warn">المطابقة بعد العدّ</Badge>
        ) : consistent ? (
          <Badge tone="good">متطابق حسابياً</Badge>
        ) : (
          <Badge tone="bad">راجع مبالغ النقل</Badge>
        )}
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
        {figures.map(([label, amount]) => (
          <div key={label}>
            <dt className="text-xs text-muted">{label}</dt>
            <dd className="font-bold tabular-nums">{amountText(amount)}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 border-t border-line pt-2 text-xs text-muted">
        المرسل + الزيادة = المستلم + ما في الطريق + النقص
      </p>
    </Panel>
  );
}
