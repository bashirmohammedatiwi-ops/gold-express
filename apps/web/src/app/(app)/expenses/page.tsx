"use client";

import {
  can,
  EXPENSE_CATEGORIES,
  EXPENSE_STATUS_LABELS,
  type Expense,
  type ExpenseStatus,
} from "@dahab/shared";
import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { useState } from "react";
import { BranchFilter, LabelOptions } from "@/components/choices";
import { Page } from "@/components/page";
import {
  Badge,
  Button,
  FilterSelect,
  Headline,
  ListState,
  LoadMore,
  Panel,
  Table,
  Toggle,
  type Tone,
} from "@/components/ui";
import { ExpenseActions } from "@/features/expenses/expense-actions";
import { ExpenseDialog } from "@/features/expenses/expense-dialog";
import { useFilters } from "@/lib/filters";
import { formatMoment, formatNumber } from "@/lib/format";
import { expensesQuery } from "@/lib/money-queries";
import { useMe } from "@/lib/queries";

const TONES: Record<ExpenseStatus, Tone> = {
  requested: "warn",
  approved: "brand",
  paid: "good",
  rejected: "bad",
  cancelled: "neutral",
};

export default function ExpensesPage() {
  const me = useMe();
  const [filters, setFilters] = useFilters("branchId", "status", "category");
  const [adding, setAdding] = useState(false);
  const query = useInfiniteQuery({ ...expensesQuery(filters), placeholderData: keepPreviousData });
  const waiting = useInfiniteQuery(
    expensesQuery({ branchId: filters.branchId, status: "requested", category: "" }),
  ).data?.pages[0];
  const expenses = query.data?.pages.flatMap((page) => page.items) ?? [];
  return (
    <Page
      title="المصروفات"
      download={{ name: "expenses", filters }}
      header={
        waiting && (
          <Headline
            value={`${formatNumber(waiting.items.length)}${waiting.nextCursor === null ? "" : "+"}`}
            label="مصروف ينتظر الموافقة"
          />
        )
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
      <div className="flex flex-wrap gap-2.5">
        <Toggle pressed={filters.status === ""} onChange={() => setFilters({ status: "" })}>
          الكل
        </Toggle>
        {(["requested", "approved", "paid"] as const).map((status) => (
          <Toggle
            key={status}
            pressed={filters.status === status}
            onChange={() => setFilters({ status })}
          >
            {EXPENSE_STATUS_LABELS[status]}
          </Toggle>
        ))}
        <FilterSelect
          label="البند"
          value={filters.category}
          onChange={(event) => setFilters({ category: event.target.value })}
        >
          <option value="">كل البنود</option>
          <LabelOptions labels={EXPENSE_CATEGORIES} />
        </FilterSelect>
        <BranchFilter value={filters.branchId} onChange={(branchId) => setFilters({ branchId })} />
      </div>
      <Panel>
        {expenses.length > 0 && (
          <Table head={["المصروف", "المبلغ (د.ع)", "الفرع", "كتبه", "الحالة", ""]}>
            {expenses.map((expense) => (
              <ExpenseRow key={expense.id} expense={expense} />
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

function ExpenseRow({ expense }: { expense: Expense }) {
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
      <td className="font-semibold tabular-nums">{formatNumber(expense.amount)}</td>
      <td>{expense.branchName ?? "الإدارة العامة"}</td>
      <td className="whitespace-nowrap">
        {expense.preparedByName}
        <span className="block text-xs text-muted">{formatMoment(expense.createdAt)}</span>
      </td>
      <td>
        <Badge tone={TONES[status]}>{EXPENSE_STATUS_LABELS[status]}</Badge>
        <span className="block text-xs text-muted">
          {status === "requested" && expense.isAboveLimit
            ? "فوق حد مدير الفرع"
            : (paidByName ?? decidedByName)}
          {expense.note && `. ${expense.note}`}
        </span>
      </td>
      <td>
        <ExpenseActions expense={expense} />
      </td>
    </tr>
  );
}
