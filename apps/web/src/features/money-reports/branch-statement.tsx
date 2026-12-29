import { type SettlementStatement, TRANSFER_KIND_LABELS, toLatinDigits } from "@dahab/shared";
import type { UseQueryResult } from "@tanstack/react-query";
import { useState } from "react";
import { PaperLink } from "@/components/paper-link";
import { Trail } from "@/components/trail";
import { Badge, ListState, Panel, SearchInput, Table } from "@/components/ui";
import { amountText, formatMoment, formatNumber } from "@/lib/format";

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
}: {
  query: UseQueryResult<SettlementStatement>;
  back?: string;
}) {
  const { data } = query;
  const [search, setSearch] = useState("");
  const [state, setState] = useState<"all" | "sent" | "missing">("all");
  const term = toLatinDigits(search.trim()).toLowerCase();
  const items = data?.items ?? [];
  const shown = items.filter(
    (line) =>
      (state === "all" || (state === "sent" ? !line.receivedAt : line.missing > 0)) &&
      [String(line.transferId), line.senderName, line.receiverName].some((text) =>
        text?.toLowerCase().includes(term),
      ),
  );
  const choices = [
    ["all", "الكل", items.length],
    ["sent", "في الطريق", items.filter((line) => !line.receivedAt).length],
    ["missing", "وصل ناقصاً", items.filter((line) => line.missing > 0).length],
  ] as const;
  return (
    <>
      {back && data && <Trail steps={[["كل الفروع", back]]}>{data.branchName}</Trail>}
      <Panel>
        {items.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 p-4">
            <div className="flex flex-wrap items-center gap-1 rounded-control bg-sand p-1">
              {choices.map(([key, label, count]) => (
                <button
                  type="button"
                  key={key}
                  aria-pressed={state === key}
                  onClick={() => setState(key)}
                  className="flex min-h-11 items-center gap-1.5 rounded-field px-2 text-xs font-semibold text-muted aria-pressed:bg-panel aria-pressed:text-link aria-pressed:shadow-sm sm:px-4"
                >
                  {label}
                  <span className="tabular-nums">{formatNumber(count)}</span>
                </button>
              ))}
            </div>
            <SearchInput
              label="رقم النقل أو اسم المرسل أو المستلم"
              value={search}
              onChange={setSearch}
            />
          </div>
        )}
        {items.length > 0 && (term || state !== "all") && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-2 text-xs text-muted">
            <span aria-live="polite">
              المعروض {formatNumber(shown.length)} من {formatNumber(items.length)}. الأرصدة والتنزيل
              للكشف الكامل.
            </span>
            <button
              type="button"
              className="min-h-11 font-bold text-link"
              onClick={() => {
                setSearch("");
                setState("all");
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
                  <When at={line.receivedAt} by={line.receiverName} missing={line.missing} />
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

const When = ({ at, by, missing = 0 }: { at: string; by: string | null; missing?: number }) => (
  <td>
    <span className="whitespace-nowrap">{formatMoment(at)}</span>
    <span className="block text-xs text-muted">{by}</span>
    {missing > 0 && (
      <span className="block text-xs font-semibold text-bad">ناقص {formatNumber(missing)}</span>
    )}
  </td>
);
