/** ملف PDF للملصقات. الشكل في labels.typ، وهنا ما يُكتب عليها */
import { formatNumber } from "@dahab/shared";
import bwipjs from "bwip-js/node";
import { compileTypst } from "../../exports/typst.ts";
import type { Label } from "./label-data.ts";

const printed = (label: Label, trackingBase: string) => ({
  code: label.destinationCode ?? "؟",
  governorate: label.governorate,
  area: label.areaName ?? "تحتاج تحديد منطقة",
  number: label.number,
  barcode: bwipjs.toSVG({ bcid: "code128", text: label.number, height: 14, includetext: false }),
  amount: label.codAmount === 0 ? "مدفوعة، لا تقبض" : `${formatNumber(label.codAmount)} د.ع`,
  recipient: label.recipientName ?? "",
  phone: label.phone,
  address: label.address,
  from: label.reference ? `${label.merchantName} · وصل ${label.reference}` : label.merchantName,
  notes: label.notes,
  qr: bwipjs.toSVG({ bcid: "qrcode", text: `${trackingBase}${label.trackingToken}` }),
  pieces: String(label.pieces),
  opening: label.allowOpen ? "يُسمح بالفتح" : "بلا فتح",
});

export const printLabels = (labels: readonly Label[], trackingBase: string): Buffer =>
  compileTypst(
    new URL("./labels.typ", import.meta.url),
    labels.map((label) => printed(label, trackingBase)),
  );
