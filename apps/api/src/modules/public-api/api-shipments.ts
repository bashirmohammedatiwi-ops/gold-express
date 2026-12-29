/** ما تفعله الواجهة بالشحنات. للمفتاح الحقيقي تنفيذ وللتجريبي آخر، والمسارات لا تعرف الفرق */
import type {
  ApiAnswered,
  ApiAnswerInput,
  ApiAnswerWays,
  ApiCounts,
  ApiCountsQuery,
  ApiShipment,
  ApiShipmentEdit,
  ApiShipmentInput,
  ApiShipmentList,
  ApiShipmentPage,
  ApiShipmentsQuery,
} from "@dahab/shared";
import type { RequestMeta } from "../../lib/actor.ts";
import type { Member } from "../../lib/member.ts";
import type { Label } from "../labels/label-data.ts";

export interface ApiShipments {
  /** isNew خطأ إذا أُرسل رقم الطلب من قبل، والشحنة عندها هي الأولى */
  create: (
    member: Member,
    input: ApiShipmentInput,
    meta: RequestMeta,
  ) => Promise<{ isNew: boolean; shipment: ApiShipment }>;
  get: (member: Member, number: string) => Promise<ApiShipmentPage>;
  list: (member: Member, query: ApiShipmentsQuery) => Promise<ApiShipmentList>;
  counts: (member: Member, query: ApiCountsQuery) => Promise<ApiCounts>;
  edit: (
    member: Member,
    number: string,
    input: ApiShipmentEdit,
    meta: RequestMeta,
  ) => Promise<ApiShipment>;
  cancel: (member: Member, number: string, meta: RequestMeta) => Promise<ApiShipment>;
  answerWays: (member: Member, number: string) => Promise<ApiAnswerWays>;
  answer: (
    member: Member,
    number: string,
    answer: ApiAnswerInput,
    meta: RequestMeta,
  ) => Promise<ApiAnswered>;
  labels: (member: Member, numbers: readonly string[]) => Promise<Label[]>;
}
