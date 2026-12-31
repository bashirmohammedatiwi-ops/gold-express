import {
  COMMISSION_STATE_LABELS,
  type CommissionTerms,
  commissionText,
  inOrderWords,
  type PartnerOverview,
} from "@dahab/shared";
import { Badge, More, Panel, PanelTitle, Row, Rows, Table } from "@/components/ui";
import { formatDate, formatMoney, formatMonth, formatNumber } from "@/lib/format";
import { OwnDownload } from "../shell/download";

const isOver = ({ state }: CommissionTerms) => state === "ended";

/** نصيبه من أجرة طلبات تجاره كما اتفقنا، وما كسبه شهراً شهراً. يدخل رصيده في «المال» */
export function CommissionPanel({
  commission: { terms, months },
}: {
  commission: NonNullable<PartnerOverview["commission"]>;
}) {
  if (terms.length === 0) return null;
  const past = terms.filter(isOver);
  const peak = Math.max(0, ...months.map(({ amount }) => amount));
  return (
    <Panel>
      <PanelTitle aside={<OwnDownload name="my-commission" label="نزّل العمولة" />}>
        عمولتك من أجورنا
      </PanelTitle>
      <Rows>
        {terms.filter((one) => !isOver(one)).map(Terms)}
        {past.length === terms.length && (
          <Row title="لا عمولة سارية الآن" detail="ما كسبته قبلها يبقى لك" />
        )}
      </Rows>
      {months.length > 0 && (
        <Table head={["الشهر", "طلبات وصلت", "عمولتك"]}>
          {months.map(({ month, shipments, amount }) => (
            <tr key={month}>
              <td>{formatMonth(month)}</td>
              <td className="tabular-nums">{formatNumber(shipments)}</td>
              <td className="font-semibold tabular-nums">
                <bdi>{formatMoney(amount)}</bdi>
                {peak > 0 && amount >= 0 && (
                  <span
                    aria-hidden
                    className="mt-1.5 block h-1.5 w-36 max-w-full overflow-hidden rounded-full bg-line"
                  >
                    <span
                      className="block h-full rounded-full bg-brand"
                      style={{ width: `${(amount / peak) * 100}%` }}
                    />
                  </span>
                )}
              </td>
            </tr>
          ))}
        </Table>
      )}
      <p className="px-5 py-4 text-muted">
        تدخل رصيدك في «المال» مع كل طلب يصل ويصل نقده إلينا، وتخرج في كشوفك.
      </p>
      {past.length > 0 && (
        <div className="px-5 pb-5">
          <More label="اتفاقات سابقة">
            <Rows>{past.map(Terms)}</Rows>
          </More>
        </div>
      )}
    </Panel>
  );
}

const Terms = ({ id, way, value, state, startsAt, endsAt }: CommissionTerms) => (
  <Row
    key={id}
    title={
      <>
        {inOrderWords(commissionText(way, value))}{" "}
        <Badge tone={state === "active" ? "good" : "neutral"}>
          {COMMISSION_STATE_LABELS[state]}
        </Badge>
      </>
    }
    detail={
      startsAt &&
      `لكل طلب أُضيف من ${formatDate(startsAt)}${endsAt ? ` حتى ${formatDate(endsAt)}` : ""}`
    }
  />
);
