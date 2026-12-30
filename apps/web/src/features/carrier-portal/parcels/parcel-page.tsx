"use client";

import {
  GOVERNORATES,
  PORTAL_PLACES,
  PORTAL_SAYINGS,
  type PortalParcelFile,
  type PortalSaying,
} from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { FilePick } from "@/components/file-pick";
import {
  Badge,
  BigAmount,
  Button,
  Dot,
  FormError,
  Lines,
  ListState,
  Notice,
  Panel,
  PanelTitle,
  Row,
  Rows,
  type Tone,
} from "@/components/ui";
import { IMAGES } from "@/features/portal/photos/photo-picker";
import { shrinkPhoto } from "@/features/portal/photos/shrink";
import { api } from "@/lib/api";
import { formatMoment, formatMoney, formatNumber, namedDay } from "@/lib/format";
import { useSave } from "@/lib/queries";
import { portalParcelQuery } from "../queries";
import { CarrierPage } from "../shell/page";
import { LastNews } from "./parcels-page";
import { Phone } from "./phone";
import { reasonText, SayDialog } from "./say-dialog";

const BACK = { href: "/shipments", label: "رجوع إلى الشحنات" };

/** شحنة واحدة: كم يقبضون ولمن، وزر ما حدث، ثم ما سُجل عنها */
export function CarrierParcelPage({ number }: { number: string }) {
  const query = useQuery(portalParcelQuery(number));
  const [answer, setAnswer] = useState<string>();
  const parcel = query.data;
  if (!parcel) {
    return (
      <CarrierPage title={`الشحنة ${number}`} back={BACK}>
        <Panel>
          <ListState query={query} empty={false} emptyText="" />
        </Panel>
      </CarrierPage>
    );
  }
  return (
    <CarrierPage
      title={`الشحنة ${number}`}
      description={parcel.isPart ? "قسم رجع منها، يعود إلينا" : PORTAL_PLACES[parcel.place]}
      back={BACK}
    >
      {answer && <Notice tone="warn">{answer}</Notice>}
      <div className="grid items-start gap-4.5 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="grid min-w-0 gap-4.5">
          <Now parcel={parcel} onAnswer={setAnswer} />
          <Customer parcel={parcel} />
        </div>
        <div className="grid min-w-0 gap-4.5">
          <Photos parcel={parcel} />
          <History parcel={parcel} />
        </div>
      </div>
    </CarrierPage>
  );
}

/** ما انتهى تقوله نتيجته: سُلّمت، رجعت، ضاعت */
const PLACE_TONES: Record<Exclude<PortalParcelFile["place"], "ended">, Tone> = {
  ...{ waiting: "warn", with_you: "brand", to_return: "warn", on_way_back: "neutral" },
};

/** الأول ذهبي، والثاني بجانبه، والبقية خلف زر واحد */
const BESIDE = 2;

function Now({
  parcel,
  onAnswer,
}: {
  parcel: PortalParcelFile;
  onAnswer: (message: string | undefined) => void;
}) {
  const { number, place, cod, can } = parcel;
  const [telling, setTelling] = useState<{ first?: PortalSaying }>();
  const receive = useSave(() =>
    api("/carrier-app/parcels/receive", { method: "POST", body: { numbers: [number] } }),
  );
  const isWaiting = can.receive || can.say.length > 0;
  return (
    <Panel waiting={isWaiting}>
      <div className="grid gap-5 p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <BigAmount label={place === "ended" ? "كان مبلغها" : "تقبضون من الزبون"}>
            {formatNumber(cod)}
          </BigAmount>
          <div className="text-end">
            {place !== "ended" && <Badge tone={PLACE_TONES[place]}>{PORTAL_PLACES[place]}</Badge>}
            {place !== "waiting" && (
              <p className="mt-2">
                <LastNews parcel={parcel} />
              </p>
            )}
          </div>
        </div>
        {isWaiting && (
          <div className="flex flex-wrap gap-2.5 *:min-w-36 *:flex-1">
            {can.receive && (
              <Button
                variant="gold"
                size="main"
                busy={receive.isPending}
                onClick={() => receive.mutate(undefined)}
              >
                وصلتنا، أكّد استلامها
              </Button>
            )}
            {can.say.slice(0, BESIDE).map((saying, index) => (
              <Button
                key={saying}
                variant={index === 0 ? "gold" : "secondary"}
                size="main"
                onClick={() => setTelling({ first: saying })}
              >
                {PORTAL_SAYINGS[saying]}
              </Button>
            ))}
            {can.say.length > BESIDE && (
              <Button variant="secondary" size="main" onClick={() => setTelling({})}>
                غير ذلك
              </Button>
            )}
          </div>
        )}
        <FormError error={receive.error} />
      </div>
      {telling && (
        <SayDialog
          parcel={parcel}
          first={telling.first}
          onSaid={(message) => {
            setTelling(undefined);
            onAnswer(message ?? undefined);
          }}
          onClose={() => setTelling(undefined)}
        />
      )}
    </Panel>
  );
}

function Customer({
  parcel: { customer, governorate, areaName, pieces },
}: {
  parcel: PortalParcelFile;
}) {
  const place = [GOVERNORATES[governorate], areaName].filter(Boolean).join("، ");
  return (
    <Panel>
      <PanelTitle>الزبون</PanelTitle>
      <div className="grid gap-4 px-5 pb-5">
        <Lines
          items={[
            ...(customer
              ? ([
                  ["الاسم", customer.name],
                  ["الهاتف", <Phone key="phone" number={customer.phone} />],
                  ...(customer.phone2
                    ? [["هاتف ثانٍ", <Phone key="phone2" number={customer.phone2} />] as const]
                    : []),
                  ["العنوان", `${place}، ${customer.address}`],
                  ...(customer.goods ? [["ما في الشحنة", customer.goods] as const] : []),
                  ...(customer.notes ? [["ملاحظة", customer.notes] as const] : []),
                  ["فتحها قبل الدفع", customer.allowOpen ? "مسموح" : "غير مسموح"],
                ] as const)
              : ([["المكان", place]] as const)),
            ["عدد القطع", formatNumber(pieces)],
          ]}
        />
        {!customer && (
          <p className="text-muted">
            اختفت بيانات الزبون لأن الشحنة لم تعد عندكم. إذا احتجتم إليه فاتصلوا بنا برقم الشحنة.
          </p>
        )}
      </div>
    </Panel>
  );
}

/** لا تُعرض الصور هنا: من صوّرها يعرفها، وبعد أن تنتهي الشحنة لا يبقى شيء عن بيت الزبون */
function Photos({ parcel: { number, photos, can } }: { parcel: PortalParcelFile }) {
  const send = useSave(async (file: File) =>
    api(`/carrier-app/parcels/${number}/photos`, {
      ...{ method: "POST", body: await shrinkPhoto(file) },
    }),
  );
  if (!can.photo && photos.length === 0) return null;
  return (
    <Panel>
      <PanelTitle>صورة الإثبات</PanelTitle>
      <div className="grid gap-3 px-5 pb-5">
        {photos.map(({ sentAt }) => (
          <p key={sentAt} className="flex items-center gap-2.5">
            <Dot tone="good" />
            وصلتنا صورة {formatMoment(sentAt)}
          </p>
        ))}
        {can.photo && (
          <>
            <p className="text-sm text-muted">
              صوّر الشحنة عند الزبون. تحفظ حقكم إذا قال إنها لم تصله.
            </p>
            <div>
              <FilePick
                label={photos.length === 0 ? "أضف صورة" : "أضف صورة أخرى"}
                name="صورة الإثبات"
                accept={IMAGES}
                busy={send.isPending}
                onPick={(file) => send.mutate(file)}
              />
            </div>
          </>
        )}
        <FormError error={send.error} />
      </div>
    </Panel>
  );
}

function History({ parcel: { history, givenAt } }: { parcel: PortalParcelFile }) {
  return (
    <Panel>
      <PanelTitle>ما سجلتموه عنها</PanelTitle>
      <Rows>
        {history.map(({ id, at, saying, reason, amount, postponedTo, note, byName, problem }) => (
          <Row
            key={id}
            mark={<Dot tone={problem ? "warn" : "brand"} />}
            title={[saying ? PORTAL_SAYINGS[saying] : "خبر", reason && reasonText(reason)]
              .filter(Boolean)
              .join("، ")}
            detail={
              <>
                {[
                  amount !== null && `قبضتم ${formatMoney(amount)}`,
                  postponedTo && `إلى ${namedDay(postponedTo)}`,
                  note,
                  byName,
                  formatMoment(at),
                ]
                  .filter(Boolean)
                  .join("، ")}
                {problem && <b className="block text-bad">{problem}</b>}
              </>
            }
          />
        ))}
        {givenAt && (
          <Row mark={<Dot tone="none" />} title="سلّمناها لكم" detail={formatMoment(givenAt)} />
        )}
      </Rows>
    </Panel>
  );
}
