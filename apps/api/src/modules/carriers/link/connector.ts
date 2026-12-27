/**
 * نظام الشركة من جهتنا: نرسل إليه شحنة، ونسأله عن واحدة، ونقرأ ما حدث منذ آخر مرة.
 * شركة بنظام مختلف: ملف يطبق Connector، وسطر في systems.ts وفي CARRIER_SYSTEMS.
 */
import type { CarrierMeaning, FailureReason, Governorate } from "@dahab/shared";
import type { CarrierNews } from "../carrier-news.ts";

export interface OutgoingParcel {
  /** رقمنا، وبه تعرف أن الشحنة نفسها أُرسلت مرتين. وما أُلغي ثم عاد إلى القائمة له غيره */
  reference: string;
  recipientName: string | null;
  phone: string;
  phone2: string | null;
  governorate: Governorate;
  areaName: string | null;
  address: string;
  codAmount: number;
  declaredValue: number | null;
  pieces: number;
  description: string | null;
  notes: string | null;
  allowOpen: boolean;
}
/** خبر عن شحنة برقمها عند الشركة */
export type NumberedNews = CarrierNews & { number: string };
export interface NewsPage {
  items: NumberedNews[];
  cursor: string | null;
  hasMore: boolean;
}

export interface Connector {
  /** رقمها عند الشركة */
  send(parcel: OutgoingParcel): Promise<string>;
  /** أُخرجت من القائمة بعد أن أُرسلت */
  cancel(number: string): Promise<void>;
  /** حالها الآن، والمبلغ الذي ستقبضه. null إذا لا تعرفها */
  read(number: string): Promise<(CarrierNews & { expects: number }) | null>;
  news(cursor: string | null): Promise<NewsPage>;
}
/** ما لم تقبله الشركة ولن تقبله بإعادة الإرسال كما هو */
export class LinkRefused extends Error {}

export interface Meaning {
  code: string;
  meaning: CarrierMeaning;
  reason: FailureReason | null;
}

export interface Address {
  baseUrl: string;
  secret: string;
  allowLocal: boolean;
}
