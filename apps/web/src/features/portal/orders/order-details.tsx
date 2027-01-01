"use client";

import { GOVERNORATES, inOrderWords, type OwnShipment, parcelHandling } from "@dahab/shared";
import { Facts } from "@/components/facts";
import { FilePick } from "@/components/file-pick";
import { PhotoStrip } from "@/components/photo-strip";
import { FormError, More, Panel, PanelTitle, Ticket } from "@/components/ui";
import { formatMoment, formatMoney, formatNumber } from "@/lib/format";
import { useSave } from "@/lib/queries";
import { own } from "../api";
import { IMAGES, OWN_PHOTOS } from "../photos/photo-picker";
import { shrinkPhoto } from "../photos/shrink";
import { changeableIn } from "./changes";
import { MoneyLines, MoneyWarning } from "./money-lines";
import { asIs, chargeOfReturn, type Say, whenYours } from "./where";

/** كم منه، كما في شاشة الإضافة. ما لا يمشي إلى الزبون لا يُوعد صاحبه بمال منه */
export function OrderMoney({ order, say = asIs }: { order: OwnShipment; say?: Say }) {
  const isGoing = order.place !== "back" && order.place !== "ended";
  const charge = chargeOfReturn(order);
  return (
    <Ticket>
      <h2 className="mb-2 text-lg">{isGoing ? "المال" : "كان على الزبون"}</h2>
      {isGoing ? (
        <>
          <MoneyLines paid={order.codAmount} fee={order.fee} net={order.net} say={say} />
          {order.codAmount > 0 && (order.net ?? 0) > 0 && (
            <p className="mt-2 text-muted">{say(whenYours(order.place))}</p>
          )}
          <MoneyWarning paid={order.codAmount} fee={order.fee} say={say} />
        </>
      ) : (
        <>
          <p className="figure text-2xl text-muted">{formatMoney(order.codAmount)}</p>
          {charge && <p className="mt-2">{say(charge)}</p>}
        </>
      )}
      {order.amount.text && !order.amount.ask && (
        <p className={order.amount.tone === "bad" ? "mt-2 text-bad" : "mt-2 text-muted"}>
          {say(inOrderWords(order.amount.text))}
        </p>
      )}
    </Ticket>
  );
}

export function OrderFacts({ order, say = asIs }: { order: OwnShipment; say?: Say }) {
  // ما يظهر فوقها مع زر تغييره لا يُكتب هنا مرة ثانية
  const isAbove = changeableIn(order).length > 0;
  const place = [GOVERNORATES[order.governorate], order.areaName];
  return (
    <Panel>
      <PanelTitle>{isAbove ? "بقية بياناته" : "الزبون والطرد"}</PanelTitle>
      <Facts
        items={[
          ...(isAbove
            ? ([["المنطقة", place.filter(Boolean).join("، ")]] as [string, string][])
            : reached(order, place)),
          ["ما في الطرد", order.description],
          ["عدد القطع", formatNumber(order.pieces)],
          ...written([
            ["مناولة الطرد", parcelHandling(order)],
            ["قناة البيع", order.channelName],
            ["ملاحظة للمندوب", isAbove ? null : order.notes],
          ]),
          ["فتح الطرد قبل الدفع", order.allowOpen ? "مسموح" : "غير مسموح"],
          ...(order.declaredValue === null
            ? []
            : ([["قيمة البضاعة", formatMoney(order.declaredValue)]] as [string, string][])),
          ...(order.reference
            ? ([[say("رقم الوصل عندك"), order.reference]] as [string, string][])
            : []),
          ...(order.storeName ? ([["المتجر", order.storeName]] as [string, string][]) : []),
          ...(order.oldNumber
            ? ([["رقمه في النظام القديم", order.oldNumber]] as [string, string][])
            : []),
        ]}
      />
      <ParcelPhotos order={order} />
    </Panel>
  );
}

/** ما لا يلزم كتابته لا يُذكر إذا تركه فارغاً */
const written = (items: [string, string | null][]) => items.filter(([, value]) => value);

/** كيف نصل إلى زبونه */
function reached(order: OwnShipment, place: (string | null)[]): [string, React.ReactNode][] {
  return [
    [
      "هاتف الزبون",
      <a key="phone" href={`tel:${order.recipientPhone}`} className="text-link">
        <bdi>{order.recipientPhone}</bdi>
      </a>,
    ],
    ...(order.recipientPhone2
      ? ([["هاتف ثانٍ", <bdi key="phone2">{order.recipientPhone2}</bdi>]] as [
          string,
          React.ReactNode,
        ][])
      : []),
    ["العنوان", [...place, order.address].filter(Boolean).join("، ")],
  ];
}

/** كيف خرج الطرد من عنده، فإذا قيل إنه وصل تالفاً عرفنا أين */
function ParcelPhotos({ order }: { order: OwnShipment }) {
  const send = useSave(async (file: File) =>
    own(`/shipments/${order.number}/photos`, { method: "POST", body: await shrinkPhoto(file) }),
  );
  if (order.photos.length === 0 && !order.mayPhoto) return null;
  return (
    <div className="grid gap-2.5 border-t border-line p-5">
      <h3 className="font-semibold">صورة الطرد قبل التسليم</h3>
      <PhotoStrip photos={order.photos} from={OWN_PHOTOS} />
      {order.mayPhoto && (
        <div className="flex flex-wrap items-center gap-3">
          <FilePick
            label="أضف صورة"
            name="صورة الطرد"
            accept={IMAGES}
            busy={send.isPending}
            onPick={(file) => send.mutate(file)}
          />
          <p className="flex-1 basis-52 text-xs text-muted">
            تحفظ حقك إذا قيل إن البضاعة وصلت تالفة أو ناقصة
          </p>
        </div>
      )}
      <FormError error={send.error} />
    </div>
  );
}

export const OrderMoves = ({ order: { steps }, say = asIs }: { order: OwnShipment; say?: Say }) => (
  <Panel className="px-5 py-2">
    <More label={`كل ما حدث له (${formatNumber(steps.length)})`}>
      <ol className="divide-y divide-line pb-3">
        {steps.map(({ at, title, by }) => (
          <li key={`${at}${title}`} className="flex flex-wrap justify-between gap-x-6 py-2.5">
            <span>
              <b className="font-semibold">{say(inOrderWords(title))}</b>
              {by && <span className="block text-xs text-muted">{by}</span>}
            </span>
            <time dateTime={at} className="text-xs text-muted">
              {formatMoment(at)}
            </time>
          </li>
        ))}
      </ol>
    </More>
  </Panel>
);
