/** المصروفات وملفها */
import {
  EXPENSE_CATEGORIES,
  EXPENSE_STATUS_LABELS,
  type Expense,
  expenseBody,
  expenseListQuery,
  expenseListSchema,
  expenseNoteBody,
  expenseSchema,
  idParam,
  type Permission,
} from "@dahab/shared";
import { type Column, sheet } from "../../exports/document.ts";
import { named } from "../../exports/filters.ts";
import { actorOf, allow, metaOf } from "../../http/guards.ts";
import type { Module } from "../../http/module.ts";
import { ExpensesService } from "./expenses.service.ts";

const SEES: [Permission, ...Permission[]] = ["cash.receive", "cash.approve", "money.read"];

const EXPENSES: Column<Expense>[] = [
  { label: "الرقم", kind: "number", width: 10, value: (e) => e.id },
  { label: "الفرع", width: 14, value: (e) => e.branchName ?? "الإدارة العامة" },
  { label: "البند", value: (e) => EXPENSE_CATEGORIES[e.category] },
  { label: "الوصف", width: 34, value: (e) => e.description },
  { label: "رقم الوصل", kind: "code", value: (e) => e.receipt },
  { label: "المبلغ (د.ع)", kind: "number", value: (e) => e.amount, total: true },
  { label: "الحالة", value: (e) => EXPENSE_STATUS_LABELS[e.status] },
  { label: "أعدّه", value: (e) => e.preparedByName },
  { label: "وافق عليه", value: (e) => e.decidedByName },
  { label: "دفعه", value: (e) => e.paidByName },
  { label: "دُفع في", kind: "moment", value: (e) => e.paidAt },
];

export const expensesModule: Module = {
  name: "expenses",
  register(app, { db, exporter }) {
    const expenses = new ExpensesService(db);
    const expense = { 200: expenseSchema };

    app.get(
      "/api/expenses",
      {
        onRequest: allow(...SEES),
        schema: { querystring: expenseListQuery, response: { 200: expenseListSchema } },
      },
      async (request) => expenses.list(actorOf(request), request.query),
    );
    app.post(
      "/api/expenses",
      {
        onRequest: allow("cash.receive", "cash.approve"),
        schema: { body: expenseBody, response: expense },
      },
      async (request) => expenses.create(actorOf(request), request.body, metaOf(request)),
    );
    app.post(
      "/api/expenses/:id/approve",
      { onRequest: allow("cash.approve"), schema: { params: idParam, response: expense } },
      async (request) => expenses.approve(actorOf(request), request.params.id, metaOf(request)),
    );
    app.post(
      "/api/expenses/:id/reject",
      {
        onRequest: allow("cash.approve"),
        schema: { params: idParam, body: expenseNoteBody, response: expense },
      },
      async (request) => {
        const { params, body } = request;
        return expenses.reject(actorOf(request), params.id, body.note, metaOf(request));
      },
    );
    app.post(
      "/api/expenses/:id/pay",
      { onRequest: allow("cash.receive"), schema: { params: idParam, response: expense } },
      async (request) => expenses.pay(actorOf(request), request.params.id, metaOf(request)),
    );
    app.post(
      "/api/expenses/:id/cancel",
      {
        onRequest: allow("cash.receive", "cash.approve"),
        schema: { params: idParam, body: expenseNoteBody, response: expense },
      },
      async (request) => {
        const { params, body } = request;
        return expenses.cancel(actorOf(request), params.id, body.note, metaOf(request));
      },
    );

    exporter.route(app, {
      name: "expenses",
      permissions: SEES,
      query: expenseListQuery.omit({ cursor: true }),
      filters: (query) => [
        ["الفرع", named("branch", query.branchId)],
        ["الحالة", query.status && EXPENSE_STATUS_LABELS[query.status]],
        ["البند", query.category && EXPENSE_CATEGORIES[query.category]],
      ],
      read: async (actor, query, maxRows) => {
        const { items, nextCursor } = await expenses.list(actor, query, maxRows);
        return {
          title: "المصروفات",
          sheets: [sheet("المصروفات", EXPENSES, items)],
          complete: nextCursor === null,
        };
      },
    });
  },
};
