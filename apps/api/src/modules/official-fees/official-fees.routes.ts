/** الرسوم الرسمية وتقريرها الشهري وملفه */
import {
  idParam,
  type OfficialFee,
  type OfficialFeeMonth,
  officialFeeBody,
  officialFeeEndBody,
  officialFeeRate,
  officialFeesSchema,
  officialFeeTotals,
  type Permission,
} from "@dahab/shared";
import { z } from "zod";
import { type Column, sheet } from "../../exports/document.ts";
import { actorOf, allow, metaOf } from "../../http/guards.ts";
import { created, done, type Module, ok } from "../../http/module.ts";
import { moneyHeaders, moneyReader } from "../money/money-reader.ts";
import { OfficialFeesService } from "./official-fees.service.ts";

const SEES: [Permission, ...Permission[]] = ["money.read", "cash.receive"];

const MONTHS: Column<OfficialFeeMonth>[] = [
  { label: "الشهر", value: ({ month }) => month.slice(0, 7) },
  { label: "المسلّمة", kind: "number", total: true, value: (m) => m.delivered },
  { label: "أجور التسليم (د.ع)", kind: "number", total: true, value: (m) => m.revenue },
  {
    label: "الرسوم (د.ع)",
    kind: "number",
    total: true,
    value: (m) => officialFeeTotals(m).owed,
  },
  { label: "يبقى لنا (د.ع)", kind: "number", total: true, value: (m) => officialFeeTotals(m).left },
  { label: "دُفع منها (د.ع)", kind: "number", total: true, value: (m) => m.paid },
];
const DUE: Column<{ month: string; name: string; amount: number }>[] = [
  { label: "الشهر", value: ({ month }) => month.slice(0, 7) },
  { label: "الرسم", width: 34, value: (d) => d.name },
  { label: "المبلغ (د.ع)", kind: "number", total: true, value: (d) => d.amount },
];
const FEES: Column<OfficialFee>[] = [
  { label: "الرسم", width: 34, value: (f) => f.name },
  { label: "كيف يُحسب", width: 34, value: officialFeeRate },
  { label: "من يوم", value: (f) => f.startsOn },
  { label: "آخر يوم", value: (f) => f.endsOn },
];

export const officialFeesModule: Module = {
  name: "official-fees",
  register(app, { db, exporter }) {
    const fees = new OfficialFeesService(db);

    app.get(
      "/api/official-fees",
      {
        onRequest: allow(...SEES),
        schema: { headers: moneyHeaders, response: { 200: officialFeesSchema } },
      },
      async (request, reply) => fees.read(moneyReader(request, reply)),
    );
    exporter.route(app, {
      name: "official-fees",
      permissions: SEES,
      query: z.object({}),
      filters: () => [],
      read: async (actor) => {
        const { months, fees: list } = await fees.read(actor);
        const due = months.flatMap((m) => m.due.map((line) => ({ month: m.month, ...line })));
        return {
          title: "الرسوم الرسمية",
          sheets: [
            sheet("الأشهر", MONTHS, months),
            sheet("كل رسم في شهره", DUE, due),
            sheet("الرسوم", FEES, list),
          ],
          complete: true,
        };
      },
    });
    app.post(
      "/api/official-fees",
      {
        onRequest: allow("prices.write"),
        schema: { body: officialFeeBody, response: { 201: created } },
      },
      async (request, reply) =>
        reply.status(201).send(await fees.add(actorOf(request), request.body, metaOf(request))),
    );
    app.post(
      "/api/official-fees/:id/end",
      {
        onRequest: allow("prices.write"),
        schema: { params: idParam, body: officialFeeEndBody, response: { 200: ok } },
      },
      async (request) => {
        await fees.end(actorOf(request), request.params.id, request.body, metaOf(request));
        return done;
      },
    );
    app.delete(
      "/api/official-fees/:id",
      {
        onRequest: allow("prices.write"),
        schema: { params: idParam, response: { 200: ok } },
      },
      async (request) => {
        await fees.remove(actorOf(request), request.params.id, metaOf(request));
        return done;
      },
    );
  },
};
