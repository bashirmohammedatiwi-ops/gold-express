import { LABEL_PAPERS, shipmentNumber } from "@dahab/shared";
import bwipjs from "bwip-js/node";
import { afterEach, expect, test, vi } from "vitest";
import * as typst from "../../exports/typst.ts";
import { printBlankLabels, printLabels } from "./print-labels.ts";

afterEach(() => {
  vi.restoreAllMocks();
});

// يكتب Typst قياس كل صفحة بالنقاط. تكرار الرقم على ورقة ثانية يفسد الدفعة.
function dimensions(pdf: Buffer) {
  const mm = (points: string | undefined) => Math.round((Number(points) * 25.4) / 72);
  return Array.from(
    pdf.toString("latin1").matchAll(/\/MediaBox\s*\[0 0 ([\d.]+) ([\d.]+)\]/g),
    (box) => [mm(box[1]), mm(box[2])],
  );
}

const numbers = [shipmentNumber(314), shipmentNumber(315)];
const shop = "W".repeat(120);

test.each(LABEL_PAPERS)("ملصق جاهز %s لكل صفحة، يحمل الرمزان الرقم نفسه فقط", (paper) => {
  const encoder = vi.spyOn(bwipjs, "toSVG");
  const render = vi.spyOn(typst, "compileTypst");
  const pdf = printBlankLabels({ paper, numbers, isTraining: true });
  expect(render.mock.calls[0]?.[1]).toEqual({
    paper,
    isTraining: true,
    labels: numbers.map((number) => ({
      number,
      qr: expect.any(String),
      barcode: expect.any(String),
    })),
  });
  expect(dimensions(pdf)).toEqual(numbers.map(() => [100, paper === "square" ? 100 : 150]));
  expect(encoder.mock.calls.map(([{ bcid, text }]) => [bcid, text])).toEqual(
    numbers.flatMap((number) => [
      ["code128", number],
      ["qrcode", number],
    ]),
  );
});

test.each(LABEL_PAPERS)(
  "ملصق الشحنة %s يحفظ QR التتبع حتى مع العنوان الطويل والطرد المتعدد",
  (paper) => {
    const encoder = vi.spyOn(bwipjs, "toSVG");
    const trackingBase = "https://example.invalid/t/";
    const labels = numbers.map((number, index) => ({
      number,
      trackingToken: `tracking-${index}`,
      merchantName: shop,
      storeName: "فرع المنصور",
      createdDay: "2026-12-30",
      governorate: "السليمانية",
      areaName: "السوق ".repeat(15),
      destinationCode: "WWWWWW",
      address: "شارع الجامعة ".repeat(32),
      reference: "وصل تجريبي",
      recipientName: "مريم ".repeat(20),
      secondPhone: "07700000000",
      pieces: 999,
      codAmount: index * 1_000_000_000,
      parcel: { no: index + 1, of: 2 },
      handling: "قابل للكسر · كبير",
      allowOpen: true,
      notes: "يُتصل أولاً ".repeat(25),
      goods: "بضاعة ".repeat(40),
    }));
    const render = vi.spyOn(typst, "compileTypst");
    const pdf = printLabels({ paper, labels, trackingBase, isTraining: true });
    expect(render.mock.calls[0]?.[1]).toMatchObject({
      labels: [
        { amount: null, parcel: "طرد 1 من 2" },
        {
          amount: "1,000,000,000",
          parcel: "طرد 2 من 2",
          sender: shop,
          store: "فرع المنصور",
          day: "2026-12-30",
          reference: "وصل تجريبي",
          notes: labels[1]?.notes,
          goods: labels[1]?.goods,
          pieces: "999",
          opening: "يُسمح بالفتح",
          handling: "قابل للكسر · كبير",
        },
      ],
    });
    expect(dimensions(pdf)).toEqual(numbers.map(() => [100, paper === "square" ? 100 : 150]));
    expect(encoder.mock.calls.map(([{ bcid, text }]) => [bcid, text])).toEqual(
      labels.flatMap(({ number, trackingToken }) => [
        ["code128", number],
        ["qrcode", trackingBase + trackingToken],
      ]),
    );
  },
);
