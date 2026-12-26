/** ملف PDF لكشوف التجار الورقية. الشكل في opening-paper.typ، وهنا ما يُكتب فيها */
import { formatDate, formatNumber } from "@dahab/shared";
import { compileTypst } from "../../../exports/typst.ts";

export interface PaperLine {
  /** رقمها القديم، أو سبب السطر */
  label: string;
  /** لحظة أو يوم */
  day: string;
  cash: number;
  fee: number;
  net: number;
}
export interface OpeningPaper {
  merchantName: string;
  oldNumber: string | null;
  branchName: string;
  /** null قبل النقل: للمراجعة لا للتوقيع */
  openedAt: string | null;
  balance: number;
  lines: PaperLine[];
  /** ما لم يوقّع عليه، ولا يدخل رصيده */
  disputes: PaperLine[];
  shipments: { oldNumber: string; recipientName: string | null; cash: number; fee: number }[];
}

const REVIEW = [
  "هذا الكشف للمراجعة قبل أن ينتقل فرعك إلى النظام الجديد، وقد يتغير حتى ليلة النقل.",
  "إذا وجدت خطأ فأخبر الفرع قبلها، ومعك ما يثبته.",
];
const FINAL = [
  "إذا وجدت خطأ لا توقّع. اعترض من تطبيق التاجر أو من الفرع خلال 30 يوماً. ما لا خلاف عليه يُدفع لك، وأخذه لا يُسقط اعتراضك.",
];

const printedLine = ({ label, day, cash, fee, net }: PaperLine) => ({
  ...{ label, day: formatDate(day), net: formatNumber(net) },
  // سطر بلا شحنة ليس له مبلغ ولا أجرة
  ...{ cash: cash === 0 ? "" : formatNumber(cash), fee: fee === 0 ? "" : formatNumber(fee) },
});

const mine = (balance: number) =>
  `${balance < 0 ? "عليّ" : "لي"} ${formatNumber(Math.abs(balance))} د.ع`;

const printed = (paper: OpeningPaper, printedAt: string) => {
  const { openedAt, balance } = paper;
  const about = [
    ["التاجر", paper.merchantName],
    ...(paper.oldNumber ? [["رقمه القديم", paper.oldNumber]] : []),
    ["الفرع", paper.branchName],
    openedAt ? ["يوم النقل", formatDate(openedAt)] : ["طُبع يوم", formatDate(printedAt)],
  ];
  return {
    title: openedAt ? "كشف الرصيد من النظام القديم" : "مراجعة الرصيد قبل النقل",
    ...{
      name: paper.merchantName,
      about,
      owed: balance < 0 ? "عليك" : "لك",
      balance: formatNumber(Math.abs(balance)),
    },
    ...{ lines: paper.lines.map(printedLine), disputes: paper.disputes.map(printedLine) },
    shipments: paper.shipments.map(({ oldNumber, recipientName, cash, fee }) => ({
      ...{ number: oldNumber, recipient: recipientName ?? "" },
      ...{ cash: formatNumber(cash), fee: formatNumber(fee) },
    })),
    terms: openedAt ? FINAL : REVIEW,
    // بجانب التوقيع، فصورة هذه الصفحة وحدها تقول من وقّع وعلى أي مبلغ
    agreed: openedAt && `أنا ${paper.merchantName}: أوافق على أن رصيدي يوم النقل ${mine(balance)}`,
  };
};

export interface PaperPile {
  papers: readonly OpeningPaper[];
  printedAt: string;
}
export const printPapers = ({ papers, printedAt }: PaperPile): Buffer =>
  compileTypst(
    new URL("./opening-paper.typ", import.meta.url),
    papers.map((one) => printed(one, printedAt)),
  );
