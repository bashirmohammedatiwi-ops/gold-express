import { type SettlementStatement, TRANSFER_KIND_LABELS } from "@dahab/shared";
import type { UseQueryResult } from "@tanstack/react-query";
import { PaperLink } from "@/components/paper-link";
import { Trail } from "@/components/trail";
import { Badge, ListState, Panel, Table } from "@/components/ui";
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
  return (
    <>
      {back && data && <Trail steps={[["كل الفروع", back]]}>{data.branchName}</Trail>}
      <Panel>
        {data && data.items.length > 0 && (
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
            {data.items.map((line) => (
              <tr key={line.transferId}>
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
