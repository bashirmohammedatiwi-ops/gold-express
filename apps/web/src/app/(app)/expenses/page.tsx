"use client";

import {
  can,
  daysAgo,
  EXPENSE_CATEGORIES,
  EXPENSE_DAYS,
  EXPENSE_STATUS_LABELS,
  type Expense,
  type ExpenseCategory,
  type ExpenseStatus,
} from "@dahab/shared";
import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { useState } from "react";
import { AmountBars } from "@/components/amount-bars";
import { BranchFilter, LabelOptions, OFFICE } from "@/components/choices";
import { Page } from "@/components/page";
import { Trail } from "@/components/trail";
import {
  Badge,
  Button,
  FilterSelect,
  Headline,
  ListState,
  LoadMore,
  More,
  Panel,
  PanelTitle,
  Strip,
  Table,
  Toggle,
  type Tone,
} from "@/components/ui";
import { ExpenseActions } from "@/features/expenses/expense-actions";
import { ExpenseDialog } from "@/features/expenses/expense-dialog";
import { PeriodPicker } from "@/features/reports/report-filters";
import { queryString } from "@/lib/api";
import { useFilters } from "@/lib/filters";
import { dayText, formatMoment, formatNumber } from "@/lib/format";
import { expenseSumsQuery, expensesQuery } from "@/lib/money-queries";
import { useMe } from "@/lib/queries";

const TONES: Record<ExpenseStatus, Tone> = {
  requested: "warn",
  approved: "brand",
  paid: "good",
  rejected: "bad",
  cancelled: "neutral",
};
/** ما ينتظر يظهر كله مهما كان يومه، فلا يضيع ما كُتب قبل هذه الأيام */
const WAITING: readonly string[] = ["requested", "approved"] satisfies ExpenseStatus[];

export default function ExpensesPage() {
  const me = useMe();
  const isMany = me.scope !== "branch";
  const [chosen, setFilters] = useFilters(
    "id",
    "branchId",
    "office",
    "status",
    "category",
    "from",
    "to",
    "by",
  );
  const [adding, setAdding] = useState(false);
  const { id, branchId, office, status, category } = chosen;
  const isWaiting = WAITING.includes(status);
  const days = {
    from: chosen.from || daysAgo(29),
    to: chosen.to || daysAgo(0),
    by: chosen.by || "spent",
  };
  const place = { branchId, office };
  const filters: Record<string, string> = id
    ? { id }
    : { ...place, status, category, ...(isWaiting ? {} : days) };
  const query = useInfiniteQuery({ ...expensesQuery(filters), placeholderData: keepPreviousData });
  const waiting = useInfiniteQuery(
    expensesQuery({ ...place, status: isWaiting ? status : "requested" }),
  ).data?.pages[0];
  const sums = useQuery({
    ...expenseSumsQuery({ ...place, ...days }),
    placeholderData: keepPreviousData,
    enabled: !isWaiting && !id,
  }).data;
  const expenses = query.data?.pages.flatMap((page) => page.items) ?? [];
  const waitingCount =
    waiting && `${formatNumber(waiting.items.length)}${waiting.nextCursor === null ? "" : "+"}`;
  const sum = category
    ? (sums?.items.find((one) => one.category === category) ?? { paid: 0, waiting: 0 })
    : sums?.total;
  const bars = !isWaiting && !id && category === "" && sums && sums.items.length > 0 && (
    <AmountBars
      items={sums.items.map((sum) => ({
        key: sum.category,
        label: EXPENSE_CATEGORIES[sum.category],
        amount: sum.paid,
        note: sum.waiting > 0 && `ولم يُدفع بعد ${formatNumber(sum.waiting)}`,
        href: `/expenses${queryString({ ...place, ...days, category: sum.category, status: "paid" })}`,
      }))}
    />
  );
  return (
    <Page
      title="المصروفات"
      download={{ name: "expenses", filters }}
      header={
        !id &&
        (isWaiting
          ? waitingCount && (
              <Headline
                value={waitingCount}
                label={`مصروف ${EXPENSE_STATUS_LABELS[status as ExpenseStatus]}`}
              />
            )
          : sum && (
              <Headline
                value={formatNumber(sum.paid)}
                label={
                  category
                    ? `دُفع لبند «${EXPENSE_CATEGORIES[category as ExpenseCategory]}» (د.ع)`
                    : "دُفع في هذه الأيام (د.ع)"
                }
                figures={[
                  { label: "كُتب ولم يُدفع بعد", value: formatNumber(sum.waiting) },
                  ...(waitingCount
                    ? [
                        {
                          label: "تنتظر الموافقة كلها",
                          value: waitingCount,
                          href: `/expenses${queryString({ ...place, status: "requested" })}`,
                          isAlert: waitingCount !== "0",
                        },
                      ]
                    : []),
                ]}
              />
            ))
      }
      actions={
        (can(me, "cash.receive") || can(me, "cash.approve")) && (
          <Button variant="gold" onClick={() => setAdding(true)}>
            <Plus aria-hidden className="size-4" />
            مصروف جديد
          </Button>
        )
      }
    >
      {id ? (
        <Trail steps={[["المصروفات", "/expenses"]]}>المصروف {id}</Trail>
      ) : (
        <div className="flex flex-wrap gap-2.5">
          <Strip>
            <Toggle pressed={status === ""} onChange={() => setFilters({ status: "" })}>
              الكل
            </Toggle>
            {(["requested", "approved", "paid"] as const).map((one) => (
              <Toggle
                key={one}
                pressed={status === one}
                onChange={() => setFilters({ status: one })}
              >
                {EXPENSE_STATUS_LABELS[one]}
              </Toggle>
            ))}
          </Strip>
          {!isWaiting && (
            <>
              <PeriodPicker from={days.from} to={days.to} onChange={setFilters} />
              <FilterSelect
                label="يُعدّ حسب"
                value={days.by}
                onChange={({ target }) => setFilters({ by: target.value })}
              >
                {Object.entries(EXPENSE_DAYS).map(([by, label]) => (
                  <option key={by} value={by}>
                    ب{label}
                  </option>
                ))}
              </FilterSelect>
            </>
          )}
          <FilterSelect
            label="البند"
            value={category}
            onChange={(event) => setFilters({ category: event.target.value })}
          >
            <option value="">كل البنود</option>
            <LabelOptions labels={EXPENSE_CATEGORIES} />
          </FilterSelect>
          <BranchFilter
            value={office ? OFFICE : branchId}
            every={me.scope === "company" ? "الفروع والإدارة" : "كل الفروع"}
            hasOffice={me.scope === "company"}
            onChange={(place) =>
              setFilters(
                place === OFFICE
                  ? { office: "true", branchId: "" }
                  : { office: "", branchId: place },
              )
            }
          />
        </div>
      )}
      {bars && (
        <Panel>
          {isMany ? (
            <>
              <PanelTitle>كل بند، ما دُفع منه</PanelTitle>
              {bars}
            </>
          ) : (
            // الفرع يأتي ليكتب مصروفاً أو يدفعه، فالقائمة أولاً
            <div className="px-5 py-1">
              <More label="كل بند، ما دُفع منه">
                <div className="-mx-5">{bars}</div>
              </More>
            </div>
          )}
        </Panel>
      )}
      <Panel>
        {expenses.length > 0 && (
          <Table
            head={[
              "المصروف",
              "يومه",
              "المبلغ (د.ع)",
              ...(isMany ? ["الفرع"] : []),
              "كتبه",
              "الحالة",
              "",
            ]}
          >
            {expenses.map((expense) => (
              <ExpenseRow key={expense.id} expense={expense} withBranch={isMany} />
            ))}
          </Table>
        )}
        <ListState
          query={query}
          empty={expenses.length === 0}
          emptyText="لا مصروفات بهذه الفلاتر."
        />
        <LoadMore query={query} />
      </Panel>
      {adding && <ExpenseDialog onClose={() => setAdding(false)} />}
    </Page>
  );
}

function ExpenseRow({ expense, withBranch }: { expense: Expense; withBranch: boolean }) {
  const { status, decidedByName, paidByName } = expense;
  return (
    <tr>
      <td className="min-w-52">
        <span className="font-semibold">{EXPENSE_CATEGORIES[expense.category]}</span>
        <span className="block text-xs text-muted">
          {expense.description}
          {expense.receipt && `، وصل ${expense.receipt}`}
        </span>
      </td>
      <td className="whitespace-nowrap">{dayText(expense.spentOn)}</td>
      <td className="font-semibold tabular-nums">{formatNumber(expense.amount)}</td>
      {withBranch && <td>{expense.branchName ?? "الإدارة العامة"}</td>}
      <td className="whitespace-nowrap">
        {expense.preparedByName}
        <span className="block text-xs text-muted">أدخله {formatMoment(expense.createdAt)}</span>
      </td>
      <td>
        <Badge tone={TONES[status]}>{EXPENSE_STATUS_LABELS[status]}</Badge>
        <span className="block text-xs text-muted">
          {status === "requested" && expense.isAboveLimit
            ? "فوق حد مدير الفرع"
            : (paidByName ?? decidedByName)}
          {expense.note && `. ${expense.note}`}
        </span>
        {expense.paidAt && (
          <span className="block text-xs text-muted">دُفع {formatMoment(expense.paidAt)}</span>
        )}
      </td>
      <td>
        <ExpenseActions expense={expense} />
      </td>
    </tr>
  );
}
