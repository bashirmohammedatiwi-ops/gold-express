import bwipjs from "bwip-js/node";

interface Label {
  number: string;
  merchantName: string;
  reference: string | null;
  recipientName: string | null;
  phone: string;
  governorate: string;
  areaName: string | null;
  destinationCode: string | null;
  address: string;
  codAmount: number;
  pieces: number;
  allowOpen: boolean;
  notes: string | null;
  trackingUrl: string;
}

const ENTITIES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};
const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (c) => ENTITIES[c] ?? c);
const money = new Intl.NumberFormat("ar-IQ-u-nu-latn");

const barcode = (text: string) =>
  bwipjs.toSVG({ bcid: "code128", text, height: 14, includetext: false });
const qr = (text: string) => bwipjs.toSVG({ bcid: "qrcode", text });

function page(label: Label): string {
  const amount =
    label.codAmount === 0
      ? "مدفوعة، لا تقبض"
      : `${money.format(label.codAmount)} <small>د.ع</small>`;
  return `<section>
    <header>
      <b class="code">${escapeHtml(label.destinationCode ?? "؟")}</b>
      <div><b>${escapeHtml(label.governorate)}</b><span>${escapeHtml(label.areaName ?? "تحتاج تحديد منطقة")}</span></div>
    </header>
    <div class="barcode">${barcode(label.number)}<bdi>${label.number}</bdi></div>
    <div class="amount">${amount}</div>
    <div class="body">
      <dl>
        <dt>إلى</dt><dd>${escapeHtml(label.recipientName ?? "")} <bdi dir="ltr">${escapeHtml(label.phone)}</bdi></dd>
        <dt>العنوان</dt><dd>${escapeHtml(label.address)}</dd>
        <dt>من</dt><dd>${escapeHtml(label.merchantName)}${label.reference ? ` · وصل <bdi>${escapeHtml(label.reference)}</bdi>` : ""}</dd>
        ${label.notes ? `<dt>ملاحظة</dt><dd>${escapeHtml(label.notes)}</dd>` : ""}
      </dl>
      <div class="qr">${qr(label.trackingUrl)}</div>
    </div>
    <footer><span>ذهب اكسبرس</span><span>القطع: ${label.pieces}</span><span>${label.allowOpen ? "يُسمح بالفتح" : "بلا فتح"}</span></footer>
  </section>`;
}

/** صفحة جاهزة للطباعة على ملصق 100×150 ملم، ملصق في كل صفحة */
export const labelsPage = (labels: Label[]): string => `<!doctype html>
<html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>ملصقات</title><style>
@page { size: 100mm 150mm; margin: 0 }
* { box-sizing: border-box; margin: 0 }
body { font-family: "IBM Plex Sans Arabic", "Noto Sans Arabic", "Segoe UI", Tahoma, sans-serif; color: #000; background: #fff }
section { width: 100mm; height: 150mm; padding: 4mm; display: flex; flex-direction: column; gap: 3mm; break-after: page; overflow: hidden }
header { display: flex; align-items: center; gap: 4mm; border-bottom: .6mm solid #000; padding-bottom: 3mm }
.code { font-size: 15mm; line-height: 1; letter-spacing: .5mm }
header div { display: flex; flex-direction: column; font-size: 5.5mm; line-height: 1.3; min-width: 0 }
.barcode { text-align: center; font-size: 5mm; font-weight: 700; letter-spacing: 1mm }
.barcode svg { display: block; width: 100%; height: 20mm }
.amount { background: #000; color: #fff; text-align: center; font-size: 9mm; font-weight: 700; padding: 1.5mm; print-color-adjust: exact; -webkit-print-color-adjust: exact }
.body { flex: 1; display: flex; gap: 3mm; min-height: 0 }
dl { flex: 1; font-size: 4mm; line-height: 1.4; overflow: hidden; min-width: 0; overflow-wrap: anywhere }
dt { font-size: 3mm } dd { font-weight: 600; margin-bottom: 1mm }
.qr svg { width: 28mm; height: 28mm; display: block }
footer { display: flex; justify-content: space-between; border-top: .3mm solid #000; padding-top: 2mm; font-size: 3.5mm }
</style></head><body>${labels.map(page).join("")}</body></html>`;
