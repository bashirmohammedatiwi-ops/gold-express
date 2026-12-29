/** نظام له واجهة بشكل واجهتنا /v1: شركة تعمل على نسخة من نظامنا، أو طبقت الدليل نفسه */
import {
  addDays,
  apiErrorSchema,
  apiEventShipmentSchema,
  apiShipmentPageSchema,
  type CarrierMeaning,
  FAILURE_REASON_CODES,
  GOVERNORATES,
  isoDayOf,
  STATEMENT_LIMITS,
  type Status,
} from "@dahab/shared";
import { z } from "zod";
import { safeJson } from "../../webhooks/safe-post.ts";
import {
  type Address,
  type Connector,
  LinkRefused,
  type Meaning,
  type NumberedNews,
  type SystemLine,
} from "./connector.ts";

/** حالاتهم حالاتنا، لكن ما هو أول الطريق عندهم وسطه عندنا */
const STATUS_MEANINGS: Record<Status, CarrierMeaning> = {
  new: "ignored",
  picked_up: "received",
  at_warehouse: "received",
  in_transit: "moving",
  out_for_delivery: "out",
  delivered: "delivered",
  partially_delivered: "partial",
  returned: "returned",
  lost: "lost",
  cancelled: "returning",
};
const plain = (code: string, meaning: CarrierMeaning): Meaning => ({ code, meaning, reason: null });
export const DAHAB_MEANINGS: Meaning[] = [
  ...Object.entries(STATUS_MEANINGS).map(([code, meaning]) => plain(code, meaning)),
  plain("postponed", "postponed"),
  plain("returning", "returning"),
  ...FAILURE_REASON_CODES.map((reason) => ({
    ...{ code: `failed.${reason}`, meaning: "failed" as const, reason },
  })),
];

const parcelNews = apiEventShipmentSchema.pick({
  ...{ number: true, status: true, is_returning: true, cod_amount: true },
  ...{ failure_reason: true, postponed_to: true },
});
type ParcelNews = z.infer<typeof parcelNews>;

const parcelLine = parcelNews.extend({
  ...{ reference: z.string().nullable(), fee: z.number().int().nullable().optional() },
  status_changed_at: z.string(),
});
const linesPage = z.object({ items: z.array(parcelLine), next: z.number().int().nullable() });
/** القائمة عندهم بيوم الإنشاء، وما انتهى في الفترة أُنشئ قبلها بأيام */
const MADE_BEFORE_DAYS = 60;
const LINES_PAGE = 100;

const lineOf = (said: z.infer<typeof parcelLine>): SystemLine => ({
  ...{ number: said.number, reference: said.reference, state: codeOf(said) },
  ...{ cash: said.cod_amount, fee: said.fee ?? null },
  day: isoDayOf(new Date(said.status_changed_at)),
});
const IS_ENDED: readonly Status[] = ["delivered", "partially_delivered", "returned", "lost"];

/** نوع لا نعرفه يُتجاوز، فلا يوقف جديد عندهم أخبار ما نعرفه */
const eventsPage = z.object({
  items: z.array(
    z.object({ id: z.number().int(), type: z.string(), created_at: z.string(), data: z.unknown() }),
  ),
  next: z.string().nullable(),
  has_more: z.boolean(),
});

function codeOf(said: ParcelNews): string {
  if (said.status !== "out_for_delivery" && said.status !== "at_warehouse") return said.status;
  if (said.is_returning) return "returning";
  if (said.postponed_to) return "postponed";
  return said.failure_reason ? `failed.${said.failure_reason}` : said.status;
}
const isPaid = ({ status }: ParcelNews) =>
  status === "delivered" || status === "partially_delivered";

const newsOf = (said: ParcelNews, externalId: string, saidAt: string): NumberedNews => ({
  ...{ externalId, number: said.number, code: codeOf(said), saidAt: new Date(saidAt) },
  amount: isPaid(said) ? said.cod_amount : null,
  postponedTo: said.postponed_to,
  note: null,
});

export function dahabConnector({ baseUrl, secret, allowLocal }: Address): Connector {
  async function ask<T>(method: "GET" | "POST", path: string, answer: z.ZodType<T>, body?: object) {
    const url = `${baseUrl.replace(/\/+$/, "")}/v1/${path}`;
    const headers = { authorization: `Bearer ${secret}` };
    const { httpStatus, error, json } = await safeJson(url, { method, headers, body, allowLocal });
    if (httpStatus === 404 && method === "GET") return null;
    if (error !== null) {
      const refusal = apiErrorSchema.safeParse(json);
      if (httpStatus === 422 && refusal.success) throw new LinkRefused(refusal.data.error.message);
      throw new Error(error);
    }
    const read = answer.safeParse(json);
    if (!read.success) throw new Error("جواب نظامها ليس بالشكل المتفق عليه");
    return read.data;
  }

  return {
    async send(parcel) {
      const made = await ask("POST", "shipments", apiShipmentPageSchema.pick({ number: true }), {
        reference: parcel.reference,
        name: parcel.recipientName,
        phone: parcel.phone,
        phone2: parcel.phone2,
        province: GOVERNORATES[parcel.governorate],
        area: parcel.areaName,
        address: parcel.address,
        cod_amount: parcel.codAmount,
        declared_value: parcel.declaredValue,
        pieces: parcel.pieces,
        description: parcel.description,
        notes: parcel.notes,
        allow_open: parcel.allowOpen,
      });
      if (!made) throw new Error("لم يعطِ نظامها رقماً للشحنة");
      return made.number;
    },
    async cancel(number) {
      await ask("POST", `shipments/${encodeURIComponent(number)}/cancel`, z.unknown());
    },
    async read(number) {
      const said = await ask(
        "GET",
        `shipments/${encodeURIComponent(number)}`,
        parcelNews.extend({ status_changed_at: z.string() }),
      );
      // الجواب نفسه مرتين خبر واحد
      if (!said) return null;
      const at = said.status_changed_at;
      return { ...newsOf(said, `${number}@${at}`, at), expects: said.cod_amount };
    },
    async news(cursor) {
      const query = cursor === null ? "" : `?after=${encodeURIComponent(cursor)}`;
      const page = await ask("GET", `events${query}`, eventsPage);
      if (!page) throw new Error("نظامها لا يعطي ما حدث");
      const items = page.items.flatMap(({ id, type, created_at, data }) => {
        const said = type.startsWith("shipment.") ? parcelNews.safeParse(data) : null;
        return said?.success ? [newsOf(said.data, `event-${id}`, created_at)] : [];
      });
      return { items, cursor: page.next, hasMore: page.has_more };
    },
    async statement({ from, to, covers }) {
      const lines: SystemLine[] = [];
      let cursor = "";
      do {
        const query = `created_from=${addDays(from, -MADE_BEFORE_DAYS)}&created_to=${to}`;
        const page = await ask("GET", `shipments?${query}&limit=${LINES_PAGE}${cursor}`, linesPage);
        if (!page) throw new Error("نظامها لا يعطي قائمة شحناته");
        for (const said of page.items) {
          const line = lineOf(said);
          const isIn = line.day >= from && line.day <= to;
          if (IS_ENDED.includes(said.status) ? isIn : covers === "all") lines.push(line);
        }
        if (lines.length > STATEMENT_LIMITS.rows) {
          throw new Error("شحناتها كثيرة في هذه الفترة، فاختر فترة أقصر");
        }
        cursor = page.next === null ? "" : `&cursor=${page.next}`;
      } while (cursor);
      return lines;
    },
    async line(number) {
      const said = await ask("GET", `shipments/${encodeURIComponent(number)}`, parcelLine);
      return said && lineOf(said);
    },
  };
}
