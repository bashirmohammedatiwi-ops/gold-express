import {
  type BoxStatement,
  type BoxStatementLine,
  ENTRY_KINDS,
  toLatinDigits,
} from "@dahab/shared";
import { ChevronDown } from "lucide-react";
import { useState } from "react";
import { PaperLink } from "@/components/paper-link";
import { Panel, SearchInput, Table } from "@/components/ui";
import { formatMoment, formatNumber } from "@/lib/format";

const signed = (value: number) => (
  <bdi dir="ltr">
    {value > 0 ? "+" : value < 0 ? "-" : ""}
    {formatNumber(Math.abs(value))}
  </bdi>
);

/** نراجع التتابع قبل التصفية، وأول الكشف وآخره على صفحتيهما فقط. */
function consistent(statement: BoxStatement, offset: number) {
  const { opening, closing, items, count } = statement;
  if (opening + statement.in - statement.out !== closing) return false;
  if (offset + items.length === count && items.length && items.at(-1)?.balance !== closing)
    return false;
  return items.every(({ balance, amount }, index) => {
    const before = items[index - 1]?.balance ?? (offset === 0 ? opening : undefined);
    return before === undefined || before + amount === balance;
  });
}

/** الأرصدة في أعلى الشاشة. هنا أنواع الحركات لمن يسأل عنها، والتنبيه إذا لم يستقم الحساب */
export function PeriodSummary({ statement, offset }: { statement: BoxStatement; offset: number }) {
  const matches = consistent(statement, offset);
  if (matches && !statement.byKind?.length) return null;
  return (
    <Panel className="px-5 py-2">
      {!matches && (
        <p role="alert" className="py-2 font-bold text-bad">
          اختلاف في حساب الرصيد، راجع الحركات
        </p>
      )}
      {statement.byKind?.length > 0 && (
        <Breakdown rows={statement.byKind} net={statement.in - statement.out} />
      )}
    </Panel>
  );
}

/** يبقى التفصيل للفترة حتى عند البحث في حركات صفحة واحدة. */
function Breakdown({ rows, net }: { rows: BoxStatement["byKind"]; net: number }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)}
        className="group flex min-h-11 w-full flex-wrap items-center gap-x-3 text-start text-sm font-bold text-link"
      >
        تفصيل الفترة حسب نوع الحركة
        <span className="font-normal text-muted">
          الصافي <b className="text-ink">{signed(net)}</b> د.ع
        </span>
        <ChevronDown aria-hidden className="ms-auto size-4 group-aria-expanded:rotate-180" />
      </button>
      {expanded && (
        <Table head={["نوع الحركة", "العدد", "الوارد", "الصادر", "الصافي"]}>
          {rows.map((row) => (
            <tr key={row.kind} className="tabular-nums">
              <td className="font-bold">{ENTRY_KINDS[row.kind]}</td>
              <td>{formatNumber(row.count)}</td>
              <td className="text-good">{formatNumber(row.in)}</td>
              <td className="text-bad">{formatNumber(row.out)}</td>
              <td className="font-bold">{signed(row.net)}</td>
            </tr>
          ))}
        </Table>
      )}
    </>
  );
}

const normalize = (value: string) => toLatinDigits(value).replace(/[,٬]/g, "").trim().toLowerCase();

export function Movements({ items, total }: { items: BoxStatementLine[]; total: number }) {
  const [search, setSearch] = useState("");
  const [direction, setDirection] = useState<"all" | "in" | "out">("all");
  const term = normalize(search);
  const found = items.filter(
    (line) =>
      !term ||
      [
        ENTRY_KINDS[line.kind],
        line.otherName,
        line.note,
        line.actorName,
        String(Math.abs(line.amount)),
      ].some((value) => value && normalize(value).includes(term)),
  );
  const incoming = found.filter((line) => line.amount > 0);
  const outgoing = found.filter((line) => line.amount < 0);
  const rows = { all: found, in: incoming, out: outgoing };
  const shown = rows[direction];
  const filtered = Boolean(term || direction !== "all");
  const choices = [
    ["all", "الكل"],
    ["in", "الوارد"],
    ["out", "الصادر"],
  ] as const;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 p-4">
        <h2 className="text-base">
          {items.length < total ? "حركات هذه الصفحة فقط" : "حركات الفترة"}
        </h2>
        <div className="flex flex-wrap items-center gap-1 rounded-control bg-sand p-1">
          {choices.map(([key, label]) => (
            <button
              type="button"
              key={key}
              aria-pressed={direction === key}
              onClick={() => setDirection(key)}
              className="flex min-h-11 items-center gap-1.5 rounded-field px-2 text-xs font-semibold text-muted aria-pressed:bg-panel aria-pressed:text-link aria-pressed:shadow-sm sm:px-4"
            >
              {label}
              <span className="tabular-nums">{formatNumber(rows[key].length)}</span>
            </button>
          ))}
        </div>
        <SearchInput
          label="بحث بالاسم أو المبلغ أو الحركة أو الملاحظة"
          value={search}
          onChange={setSearch}
        />
      </div>
      {filtered && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-sand px-4 py-2 text-sm">
          <div aria-live="polite">
            {shown.length ? (
              <strong>
                صافي المعروض ({formatNumber(shown.length)} من {formatNumber(items.length)}){" "}
                {signed(shown.reduce((sum, line) => sum + line.amount, 0))} د.ع
              </strong>
            ) : (
              <strong>لا توجد حركة مطابقة في هذه الصفحة</strong>
            )}
            <span className="block text-xs text-muted">
              التصفية لا تغيّر الأرصدة أو إجماليات الفترة أو ملف التنزيل.
            </span>
          </div>
          <button
            type="button"
            className="min-h-11 font-bold text-link"
            onClick={() => {
              setSearch("");
              setDirection("all");
            }}
          >
            مسح التصفية
          </button>
        </div>
      )}
      {shown.length > 0 && <Moves items={shown} />}
    </>
  );
}

const Moves = ({ items }: { items: BoxStatementLine[] }) => (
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
