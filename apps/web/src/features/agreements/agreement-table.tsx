import type { Agreement } from "@dahab/shared";
import { OpenLink, Table } from "@/components/ui";
import { formatNumber } from "@/lib/format";
import { AgreementBadge } from "./agreement-badge";
import { destinationOf, periodOf } from "./agreement-text";

/** السطر الأول من الأسعار يكفي للتعرف على الاتفاق، والباقي في صفحته */
function RatesSummary({ rates }: Pick<Agreement, "rates">) {
  const [first, ...rest] = rates;
  if (!first) return null;
  return (
    <>
      {destinationOf(first)}{" "}
      <span className="font-semibold tabular-nums">{formatNumber(first.fee)}</span>
      {rest.length > 0 && (
        <span className="block text-xs text-muted">وأسعار أخرى: {formatNumber(rest.length)}</span>
      )}
    </>
  );
}

export function AgreementTable({ agreements }: { agreements: Agreement[] }) {
  return (
    <Table head={["التاجر أو المتجر", "السعر (د.ع)", "المدة", "أعدّه", "الحالة", ""]}>
      {agreements.map((agreement) => (
        <tr key={agreement.id}>
          <td>
            <span className="block font-semibold">
              {agreement.storeName ?? agreement.merchantName}
            </span>
            <span className="text-xs text-muted">
              {agreement.storeName === null ? "كل متاجره" : `متجر ${agreement.merchantName}`}،{" "}
              {agreement.branchName}
            </span>
          </td>
          <td>
            <RatesSummary rates={agreement.rates} />
          </td>
          <td>{periodOf(agreement)}</td>
          <td>{agreement.preparedByName}</td>
          <td>
            <AgreementBadge state={agreement.state} />
          </td>
          <td className="text-end">
            <OpenLink
              href={`/agreements/${agreement.id}`}
              label={`فتح سعر ${agreement.storeName ?? agreement.merchantName}`}
            />
          </td>
        </tr>
      ))}
    </Table>
  );
}
