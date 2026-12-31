"use client";

import { type RemitBranch, TRANSFER_STATUS_LABELS } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import {
  Badge,
  Headline,
  ListState,
  OpenLink,
  Panel,
  PanelTitle,
  SearchInput,
  Table,
  Toggle,
} from "@/components/ui";
import { DownloadButton } from "@/features/downloads/download-button";
import { amountText, formatMoment, formatNumber } from "@/lib/format";
import { remitBranchesQuery } from "@/lib/money-queries";
import { useMoneyReader } from "@/lib/money-reader";

/** ما على الفروع كلها. ما أُخفي منه لا يدخل المجموع، فلا يُعرض معه */
export function RemitTotals() {
  const read = useQuery(remitBranchesQuery(useMoneyReader()));
  const branches = read.isSuccess ? read.data : undefined;
  if (!branches || branches.some(({ required }) => required === null)) return null;
  const sum = (amounts: (number | null)[]) =>
    formatNumber(amounts.reduce<number>((total, amount) => total + (amount ?? 0), 0));
  const over = branches.filter(({ isOverLimit }) => isOverLimit).length;
  return (
    <Headline
      value={sum(branches.map(({ required }) => required))}
      label="المطلوب توريده، د.ع"
      figures={[
        { label: "في صناديق الفروع", value: sum(branches.map(({ boxes }) => boxes)) },
        { label: "فروع فوق حد النقد", value: formatNumber(over), isAlert: over > 0 },
      ]}
    />
  );
}

/** ما يظهر قبل البحث. ما فوق الحد أولاً، فلا يضيع بين مئات الفروع */
const SHOWN = 20;

/** المطلوب من كل فرع. يُفتح الفرع منه ليُعتمد توريده أو يُتابع */
export function RemitBranches() {
  const query = useQuery(remitBranchesQuery(useMoneyReader()));
  const [search, setSearch] = useState("");
  const [onlyOver, setOnlyOver] = useState(false);
  const branches = query.isSuccess ? query.data : [];
  const over = branches.filter(({ isOverLimit }) => isOverLimit);
  const found = (onlyOver ? over : branches).filter(({ branchName }) =>
    branchName.includes(search.trim()),
  );
  const shown = found.slice(0, SHOWN);
  return (
    <Panel>
      <PanelTitle
        aside={query.isSuccess && <DownloadButton name="remit-branches" label="نزّل المطلوب" />}
      >
        المطلوب من كل فرع
      </PanelTitle>
      <div className="flex flex-wrap gap-2.5 px-5 pb-4">
        <SearchInput label="اسم الفرع" value={search} onChange={setSearch} />
        <Toggle pressed={onlyOver} onChange={() => setOnlyOver(!onlyOver)}>
          فوق حد النقد {formatNumber(over.length)}
        </Toggle>
      </div>
      {shown.length > 0 && (
        <Table head={["الفرع", "في صناديقه (د.ع)", "يبقى فيه", "المطلوب توريده", "المرحلة", ""]}>
          {shown.map((branch) => (
            <BranchRow key={branch.branchId} branch={branch} />
          ))}
        </Table>
      )}
      {found.length > shown.length && (
        <p className="px-5 py-3 text-xs text-muted">
          أول {formatNumber(shown.length)} من {formatNumber(found.length)}. ابحث باسم الفرع لترى
          غيرها.
        </p>
      )}
      <ListState query={query} empty={found.length === 0} emptyText="لا يوجد فرع بهذا البحث." />
    </Panel>
  );
}

const BranchRow = ({
  branch: { branchId, branchName, boxes, kept, required, isOverLimit, open, lastSentAt },
}: {
  branch: RemitBranch;
}) => (
  <tr>
    <td className="whitespace-nowrap font-semibold">{branchName}</td>
    <td className="tabular-nums">
      {amountText(boxes)}
      {isOverLimit && <span className="block text-xs text-bad">فوق حد النقد</span>}
    </td>
    <td className="text-muted tabular-nums">{formatNumber(kept)}</td>
    <td className="font-semibold tabular-nums">{amountText(required)}</td>
    <td>
      {open && <Badge tone="warn">{TRANSFER_STATUS_LABELS[open.status]}</Badge>}
      <span className="block text-xs text-muted">
        {lastSentAt ? `آخر توريد ${formatMoment(lastSentAt)}` : "لا توريد سابق"}
      </span>
    </td>
    <td className="text-end">
      <OpenLink
        href={open ? `/remit/${open.id}` : `/remit?branchId=${branchId}`}
        label={`توريد ${branchName}`}
      />
    </td>
  </tr>
);
