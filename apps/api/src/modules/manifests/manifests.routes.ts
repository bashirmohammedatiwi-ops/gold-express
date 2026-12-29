/** كشوف التوزيع: كل قائمة خرج بها مندوب، برقمها الثابت */
import {
  formatDate,
  formatDateTime,
  idParam,
  MANIFEST_ENDING_LABELS,
  type Manifest,
  type ManifestItem,
  manifestFileSchema,
  manifestListQuery,
  manifestListSchema,
  type OwnManifestFile,
  ownManifestFileSchema,
  ownManifestsQuery,
  type Permission,
  STILL_WITH_HIM,
} from "@dahab/shared";
import type { Db } from "../../db/client.ts";
import { type Column, facts, sheet, UNTIL_COUNTED } from "../../exports/document.ts";
import type { Exporter } from "../../exports/exporter.ts";
import { named } from "../../exports/filters.ts";
import { actorOf, allow } from "../../http/guards.ts";
import type { App, Module } from "../../http/module.ts";
import { followManifests } from "./follow-manifests.ts";
import { listManifests, manifestFile, ownManifestFile, ownManifests } from "./manifests.ts";

const READERS: [Permission, ...Permission[]] = [
  "branches.read",
  "shipments.store",
  "couriers.witness",
  "couriers.supervise",
];

export const manifestsModule: Module = {
  name: "manifests",
  register(app, { db, events, exporter }) {
    events.onShipment(followManifests);
    manifestExports(app, exporter, db);
    app.get(
      "/api/manifests",
      {
        onRequest: allow(...READERS),
        schema: { querystring: manifestListQuery, response: { 200: manifestListSchema } },
      },
      async (request) => listManifests(db, actorOf(request), request.query),
    );
    app.get(
      "/api/manifests/:id",
      {
        onRequest: allow(...READERS),
        schema: { params: idParam, response: { 200: manifestFileSchema } },
      },
      async (request) => manifestFile(db, actorOf(request), request.params.id),
    );
    app.get(
      "/api/courier-app/manifests",
      {
        onRequest: allow("shipments.carry"),
        schema: { querystring: ownManifestsQuery, response: { 200: manifestListSchema } },
      },
      async (request) => ownManifests(db, actorOf(request), request.query),
    );
    app.get(
      "/api/courier-app/manifests/:id",
      {
        onRequest: allow("shipments.carry"),
        schema: { params: idParam, response: { 200: ownManifestFileSchema } },
      },
      async (request) => ownManifestFile(db, actorOf(request), request.params.id),
    );
  },
};

const MANIFESTS: Column<Manifest>[] = [
  { label: "الكشف", kind: "number", value: (m) => m.id },
  { label: "المندوب", width: 22, value: (m) => m.courierName },
  { label: "اليوم", value: (m) => formatDate(m.day) },
  { label: "خرج", kind: "moment", value: (m) => m.leftAt },
  { label: "الشحنات", kind: "number", value: (m) => m.count, total: true },
  { label: "سُلّمت", kind: "number", value: (m) => m.delivered, total: true },
  { label: "رجعت", kind: "number", value: (m) => m.returned, total: true },
  { label: "نُقلت أو فُقدت", kind: "number", value: (m) => m.gone, total: true },
  { label: STILL_WITH_HIM, kind: "number", value: (m) => m.left, total: true },
  { label: "الفرع", value: (m) => m.branchName, excelOnly: true },
];

type Item = OwnManifestFile["items"][number];
const endingText = ({ ending }: Pick<Item, "ending">) =>
  ending ? MANIFEST_ENDING_LABELS[ending] : STILL_WITH_HIM;
const ITEMS: Column<ManifestItem>[] = [
  { label: "رقم الشحنة", kind: "code", value: (i) => i.number },
  { label: "المتجر", width: 18, value: (i) => i.merchantName },
  { label: "الزبون", width: 18, value: (i) => i.recipientName },
  { label: "الهاتف", kind: "code", value: (i) => i.phone },
  { label: "المنطقة", value: (i) => i.areaName },
  { label: "العنوان", width: 24, value: (i) => i.address },
  { label: "القطع", kind: "number", value: (i) => i.pieces, total: true },
  { label: "المبلغ (د.ع)", kind: "number", value: (i) => i.codAmount ?? UNTIL_COUNTED },
  { label: "انتهت", value: endingText },
];
const OWN_ITEMS: Column<Item>[] = [
  { label: "رقم الشحنة", kind: "code", value: (i) => i.number },
  { label: "الزبون", width: 22, value: (i) => i.recipientName },
  { label: "المنطقة", value: (i) => i.areaName },
  { label: "المبلغ (د.ع)", kind: "number", value: (i) => i.codAmount },
  { label: "انتهت", value: endingText },
];

/** مكان يُكتب فيه بالقلم */
const BLANK = "…………………………";

/** ما على رأس الورقة. رقمها ثابت، فمن طبعها ثانية رآه نفسه وكتب عليها «نسخة» */
const headOf = (m: Manifest): [string, string | number | null][] => [
  ["المندوب", m.courierName],
  ["الفرع", m.branchName],
  ["خرج", m.leftAt ? formatDateTime(m.leftAt) : "لم يوافق عليه بعد"],
  ["الشحنات", m.count],
  ["سُلّمت", m.delivered],
  ["رجعت", m.returned],
  [STILL_WITH_HIM, m.left],
];

function manifestExports(app: App, exporter: Exporter, db: Db): void {
  exporter.route(app, {
    name: "manifests",
    permissions: READERS,
    query: manifestListQuery.omit({ cursor: true }),
    filters: ({ branchId, courierId, q, day }) => [
      ["الفرع", named("branch", branchId)],
      ["المندوب", named("user", courierId)],
      ["بحث", q],
      ["اليوم", day && formatDate(day)],
    ],
    read: async (actor, query, maxRows) => {
      const { items, nextCursor } = await listManifests(db, actor, query, maxRows);
      return {
        title: "كشوف التوزيع",
        sheets: [sheet("الكشوف", MANIFESTS, items)],
        complete: nextCursor === null,
      };
    },
  });
  exporter.route(app, {
    name: "manifest",
    kind: "document",
    hasPhones: true,
    permissions: READERS,
    query: idParam,
    read: async (actor, { id }) => {
      const manifest = await manifestFile(db, actor, id);
      return {
        title: `كشف توزيع ${id}`,
        // قبل أن يوافق عليه قد يزيد
        stamp: manifest.leftAt ? null : "مسودة",
        sheets: [
          facts("الكشف", [...headOf(manifest), ["توقيع المندوب", BLANK], ["توقيع المخزن", BLANK]]),
          sheet("الشحنات", ITEMS, manifest.items),
        ],
      };
    },
  });
  exporter.route(app, {
    name: "my-manifest",
    permissions: ["shipments.carry"],
    query: idParam,
    read: async (actor, { id }) => {
      const manifest = await ownManifestFile(db, actor, id);
      return {
        title: `كشف توزيع ${id}`,
        sheets: [facts("الكشف", headOf(manifest)), sheet("الشحنات", OWN_ITEMS, manifest.items)],
      };
    },
  });
}
