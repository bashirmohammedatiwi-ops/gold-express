/** ما يعود إلى التاجر: ما ينتظره في مخزن فرعه، وكشف كل مرة سُلّم إليه الراجع */
import {
  type ApiReturnStatementPage,
  type ApiReturnStatements,
  type ApiReturnStatementsQuery,
  type ApiReturns,
  type ApiReturnsQuery,
  apiReturnStatementPageSchema,
  apiReturnStatementsQuery,
  apiReturnStatementsSchema,
  apiReturnsQuery,
  apiReturnsSchema,
  idParam,
} from "@dahab/shared";
import type { App } from "../../http/module.ts";
import type { Member } from "../../lib/member.ts";
import type { KeyAuth } from "../merchant-keys/key-auth.ts";
import { type ApiGuard, keyOf } from "./api-guard.ts";

/** للمفتاح الحقيقي تنفيذ وللتجريبي آخر */
export interface ApiReturnsReader {
  waiting: (member: Member, query: ApiReturnsQuery) => Promise<ApiReturns>;
  statements: (member: Member, query: ApiReturnStatementsQuery) => Promise<ApiReturnStatements>;
  statement: (member: Member, id: number) => Promise<ApiReturnStatementPage>;
}

export function returnRoutes(
  v1: App,
  guard: ApiGuard,
  returnsOf: (auth: KeyAuth) => ApiReturnsReader,
): void {
  const onRequest = guard("shipments.read");
  v1.get(
    "/returns",
    {
      onRequest,
      schema: { querystring: apiReturnsQuery, response: { 200: apiReturnsSchema } },
    },
    async (request) => {
      const auth = keyOf(request);
      return returnsOf(auth).waiting(auth.member, request.query);
    },
  );
  v1.get(
    "/return-statements",
    {
      onRequest,
      schema: {
        querystring: apiReturnStatementsQuery,
        response: { 200: apiReturnStatementsSchema },
      },
    },
    async (request) => {
      const auth = keyOf(request);
      return returnsOf(auth).statements(auth.member, request.query);
    },
  );
  v1.get(
    "/return-statements/:id",
    { onRequest, schema: { params: idParam, response: { 200: apiReturnStatementPageSchema } } },
    async (request) => {
      const auth = keyOf(request);
      return returnsOf(auth).statement(auth.member, request.params.id);
    },
  );
}
