/** ملف PDF للملصقات. الشكل في labels.typ، وهنا ما يُكتب عليها */
import { formatNumber, type LabelPaper, parcelText } from "@dahab/shared";
import bwipjs from "bwip-js/node";
import { compileTypst } from "../../exports/typst.ts";
import type { Label } from "./label-data.ts";

// مستوى تصحيح QR المتوسط، كي يظل الرمز مقروءاً مع عيوب الطباعة البسيطة.
const qrOptions = { bcid: "qrcode", eclevel: "M" } as const;

// في الملصق الجاهز يُقرأ الرقم نفسه بأيّ قارئ. رابط التتبّع يخص الشحنة المسجّلة فقط.
const codes = (number: string, qr: string) => ({
  number,
  barcode: bwipjs.toSVG({ bcid: "code128", text: number, height: 14, includetext: false }),
  qr: bwipjs.toSVG({ ...qrOptions, text: qr }),
});

const printed = (label: Label, trackingBase: string) => ({
  code: label.destinationCode ?? "؟",
  governorate: label.governorate,
  area: label.areaName ?? "تحتاج تحديد منطقة",
  ...codes(label.number, `${trackingBase}${label.trackingToken}`),
  amount: label.codAmount === 0 ? "مدفوعة، لا تقبض" : `${formatNumber(label.codAmount)} د.ع`,
  recipient: label.recipientName ?? "",
  phone2: label.secondPhone,
  address: label.address,
  from: label.reference ? `${label.merchantName} · وصل ${label.reference}` : label.merchantName,
  goods: label.goods,
  notes: label.notes,
  pieces: String(label.pieces),
  handling: label.handling ?? null,
  parcel: label.parcel && parcelText(label.parcel),
  opening: label.allowOpen ? "يُسمح بالفتح" : "بلا فتح",
});

export interface LabelSheet {
  labels: readonly Label[];
  paper: LabelPaper;
  trackingBase: string;
  isTraining: boolean;
}
export const printLabels = ({ labels, paper, trackingBase, isTraining }: LabelSheet): Buffer =>
  compileTypst(new URL("./labels.typ", import.meta.url), {
    paper,
    notice: isTraining ? "تدريب، لا تُوصّل" : null,
    labels: labels.map((label) => printed(label, trackingBase)),
  });

export interface BlankSheet {
  numbers: string[];
  shop: string;
  paper: LabelPaper;
  isTraining: boolean;
}

export function printBlankLabels({ numbers, shop, paper, isTraining }: BlankSheet) {
  return compileTypst(new URL("./blank-labels.typ", import.meta.url), {
    paper,
    shop,
    notice: isTraining ? "تدريب، لا تُوصّل" : null,
    labels: numbers.map((number) => codes(number, number)),
  });
}
