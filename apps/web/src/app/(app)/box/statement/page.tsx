"use client";

import { type BoxStatement, ENTRY_KINDS, FIRST_PERIOD, periodSaid } from "@dahab/shared";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { BranchFilter } from "@/components/choices";
import { Page } from "@/components/page";
import { PaperLink } from "@/components/paper-link";
import { FilterSelect, Headline, ListState, Notice, Pages, Panel, Table } from "@/components/ui";
import { PeriodPicker } from "@/features/reports/report-filters";
import { useFilters } from "@/lib/filters";
import { formatMoment, formatNumber } from "@/lib/format";
import { useMe } from "@/lib/queries";
import { boxesQuery, boxStatementQuery } from "@/lib/report-queries";

const SIZE = 50;

/** ما كان في صندوق موظف، وكل ما دخل وخرج، وما بقي. وكل حركة تفتح ورقتها */
export default function BoxStatementPage() {
  const me = useMe();
  const [chosen, set] = useFilters("branchId", "id", "from", "to", "page");
  const from = chosen.from || FIRST_PERIOD.from;
  const to = chosen.to || FIRST_PERIOD.to;
  // صناديق الشركة كلها آلاف، فمن لم يختر فرعاً يرى صناديق الإدارة
  const isOffice = me.scope === "company" && chosen.branchId === "";
  const boxes = useQuery(boxesQuery({ branchId: chosen.branchId, office: isOffice ? "true" : "" }));
  const id = chosen.id || String(boxes.data?.[0]?.id ?? "");
  const query = useQuery({
    ...boxStatementQuery(id, { from, to, page: chosen.page }),
    placeholderData: keepPreviousData,
    enabled: id !== "",
  });
  const { data } = query;
  return (
    <Page
      title="كشف الصندوق"
      description={data && `${data.ownerName}، ${data.branchName ?? "الإدارة العامة"}`}
      {...(id && { download: { name: "box-statement", filters: { id, from, to } } })}
      header={
        data && (
          <Headline
            value={formatNumber(data.closing)}
            label="بقي في الصندوق (د.ع)"
            figures={[
              { label: "كان فيه", value: formatNumber(data.opening) },
              { label: "+ دخل", value: formatNumber(data.in) },
              { label: "− خرج", value: formatNumber(data.out) },
            ]}
          />
        )
      }
    >
      <div className="flex flex-wrap gap-2.5">
        <BranchFilter
          value={chosen.branchId}
          every={me.scope === "company" ? "الإدارة العامة" : "كل الفروع"}
          onChange={(branchId) => set({ branchId, id: "", page: "" })}
        />
        {boxes.data && boxes.data.length > 1 && (
          <FilterSelect
            label="الصندوق"
            className="sm:w-60"
            value={id}
            onChange={({ target }) => set({ id: target.value, page: "" })}
          >
            {boxes.data.map((box) => (
              <option key={box.id} value={box.id}>
                {box.ownerName}
                {!box.isActive && " (متوقف)"}
              </option>
            ))}
          </FilterSelect>
        )}
        <PeriodPicker from={from} to={to} onChange={(days) => set({ ...days, page: "" })} />
      </div>
      {data?.isOwn && <OwnBoxNote statement={data} />}
      <Panel>
        {data && data.items.length > 0 && <Moves statement={data} />}
        {boxes.data?.length === 0 ? (
          <ListState
            query={boxes}
            empty
            emptyText="لا صندوق هنا بعد. يُفتح مع أول نقد يستلمه صاحبه."
          />
        ) : (
          <ListState
            query={id ? query : boxes}
            empty={data?.items.length === 0}
            emptyText={`لا حركة ${periodSaid(from, to)}.`}
          />
        )}
        {data && data.count > SIZE && (
          <Pages
            page={Number(chosen.page) || 1}
            size={SIZE}
            total={data.count}
            onChange={(page) => set({ page: String(page) })}
          />
        )}
      </Panel>
    </Page>
  );
}

/** لو رأى رصيده الآن لعرف كم يجب أن يعدّ */
const OwnBoxNote = ({ statement: { untilCheck } }: { statement: BoxStatement }) => (
  <Notice tone="neutral">
    {untilCheck
      ? `ترى صندوقك حتى آخر جرد له، ${formatMoment(untilCheck)}. وما بعده يظهر حين تجرده.`
      : "يظهر كشف صندوقك بعد أول جرد له."}
  </Notice>
);

const Moves = ({ statement: { items } }: { statement: BoxStatement }) => (
  <Table head={["الحركة", "الوقت", "دخل", "خرج", "بقي بعدها", "سجّلها"]}>
    {items.map((line) => (
      <tr key={line.entryId}>
        <td className="min-w-44">
          <PaperLink paper={line.paper}>{ENTRY_KINDS[line.kind]}</PaperLink>
          {(line.otherName || line.note) && (
            <span className="block text-xs text-muted">
              {[line.otherName, line.note].filter(Boolean).join("، ")}
            </span>
          )}
        </td>
        <td className="whitespace-nowrap">{formatMoment(line.at)}</td>
        <td className="font-semibold text-good tabular-nums">
          {line.amount > 0 && formatNumber(line.amount)}
        </td>
        <td className="font-semibold text-bad tabular-nums">
          {line.amount < 0 && formatNumber(-line.amount)}
        </td>
        <td className="font-bold tabular-nums">{formatNumber(line.balance)}</td>
        <td>{line.actorName}</td>
      </tr>
    ))}
  </Table>
);
