"use client";

import {
  counted,
  GOVERNORATES,
  MOST_BULK,
  type PortalParcel,
  type PortalReceived,
} from "@dahab/shared";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { ScanBarcode } from "lucide-react";
import { useState } from "react";
import { CountedHeadline } from "@/components/counted-headline";
import {
  Button,
  CheckLine,
  FormError,
  ListState,
  LoadMore,
  Notice,
  Panel,
  PanelTitle,
  Row,
  Rows,
  StickyBar,
  TextField,
} from "@/components/ui";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { formatMoment, formatMoney } from "@/lib/format";
import { useSave } from "@/lib/queries";
import { NotFromHere } from "../home-page";
import { portalHomeQuery, portalParcelsQuery, useCarrierUser } from "../queries";
import { CarrierPage } from "../shell/page";

/** عدّ ثم تأكيد. ما لم يُعلَّم يبقى بعهدتنا، فلا يُضغط «أكّد الكل» بلا عد */
export function ReceivePage() {
  const { mayTell } = useCarrierUser();
  const query = useInfiniteQuery(portalParcelsQuery({ view: "waiting" }));
  const waiting = useQuery(portalHomeQuery).data?.counts.waiting;
  const parcels = query.data?.pages.flatMap((page) => page.items) ?? [];
  const [ticked, setTicked] = useState<readonly string[]>([]);
  const [result, setResult] = useState<PortalReceived>();
  const save = useSave(receiveAll);
  const listed = parcels.map(({ number }) => number);
  // ما أكده زميل قبل لحظة خرج من القائمة
  const chosen = query.hasNextPage ? ticked : ticked.filter((number) => listed.includes(number));
  const tick = (number: string, on: boolean) =>
    setTicked((before) => [...before.filter((one) => one !== number), ...(on ? [number] : [])]);
  return (
    <CarrierPage
      title="تأكيد الاستلام"
      download={{ name: "portal-parcels", filters: { view: "waiting" } }}
      header={
        waiting && (
          <div className="pb-4.5">
            <CountedHeadline count={waiting} noun="shipment" rest="بانتظار تأكيدكم" />
          </div>
        )
      }
    >
      {!mayTell && <NotFromHere />}
      {result && <Result result={result} />}
      {mayTell && parcels.length > 0 && (
        <Scan
          isListed={(number) => listed.includes(number) || query.hasNextPage}
          isTicked={(number) => ticked.includes(number)}
          onScan={(number) => tick(number, true)}
        />
      )}
      <Panel waiting={parcels.length > 0}>
        <PanelTitle
          aside={
            mayTell &&
            parcels.length > 0 &&
            chosen.length < listed.length && (
              <Button
                variant="quiet"
                onClick={() => setTicked([...new Set([...ticked, ...listed])])}
              >
                علّم الكل
              </Button>
            )
          }
        >
          ما خرج إليكم
        </PanelTitle>
        <Rows>
          {parcels.map((parcel) => (
            <Row
              key={parcel.id}
              title={
                <CheckLine
                  checked={ticked.includes(parcel.number)}
                  disabled={!mayTell}
                  onChange={(on) => tick(parcel.number, on)}
                >
                  <bdi>{parcel.number}</bdi>
                </CheckLine>
              }
              // تحت الرقم لا تحت المربع
              detail={<span className="block ps-7.5">{aboutOf(parcel)}</span>}
            />
          ))}
        </Rows>
        <ListState
          query={query}
          empty={parcels.length === 0}
          emptyText="لا شيء ينتظر التأكيد. حين نسلّمكم شحنات تظهر هنا."
        />
        <LoadMore query={query} />
        {mayTell && parcels.length > 0 && (
          <StickyBar
            stick="sticky bottom-0 max-lg:bottom-15"
            className="grid gap-3 rounded-b-panel border-t border-line bg-panel p-4"
          >
            <FormError error={save.error} />
            <Button
              variant="gold"
              size="main"
              disabled={chosen.length === 0}
              busy={save.isPending}
              onClick={() =>
                save.mutate(chosen, {
                  onSuccess: (received) => {
                    setResult(received);
                    setTicked([]);
                  },
                })
              }
            >
              {chosen.length === 0
                ? "علّم ما وصلكم"
                : `أكّد استلام ${counted(chosen.length, "shipment", "object")}`}
            </Button>
          </StickyBar>
        )}
      </Panel>
    </CarrierPage>
  );
}

/** السيرفر يأخذ مئة في كل مرة */
async function receiveAll(numbers: readonly string[]): Promise<PortalReceived> {
  const all: PortalReceived = { received: 0, refused: [] };
  for (let from = 0; from < numbers.length; from += MOST_BULK) {
    const one = await api<PortalReceived>("/carrier-app/parcels/receive", {
      ...{ method: "POST", body: { numbers: numbers.slice(from, from + MOST_BULK) } },
    });
    all.received += one.received;
    all.refused.push(...one.refused);
  }
  return all;
}

const aboutOf = ({ customer, governorate, areaName, cod, givenAt }: PortalParcel): string =>
  [
    ...[customer?.name, GOVERNORATES[governorate], areaName, formatMoney(cod)],
    givenAt && `خرجت ${formatMoment(givenAt)}`,
  ]
    .filter(Boolean)
    .join("، ");

function Result({ result: { received, refused } }: { result: PortalReceived }) {
  return (
    <>
      {received > 0 && (
        <Notice tone="good">
          {counted(received, "shipment")} صارت بعهدتكم. تجدونها في «الشحنات».
        </Notice>
      )}
      {refused.length > 0 && (
        <Notice tone="bad">
          <ul>
            {refused.map(({ number, message }) => (
              <li key={number}>
                <bdi>{number}</bdi>: {message}
              </li>
            ))}
          </ul>
        </Notice>
      )}
    </>
  );
}

/** ماسح الباركود يكتب الرقم ويضغط Enter، ومن بلا ماسح يكتبه */
function Scan({
  isListed,
  isTicked,
  onScan,
}: {
  isListed: (number: string) => boolean;
  isTicked: (number: string) => boolean;
  onScan: (number: string) => void;
}) {
  const [last, setLast] = useState<{ number: string; problem: string | null }>();
  return (
    <form
      className="grid gap-1 sm:max-w-lg"
      onSubmit={(event) => {
        const form = event.currentTarget;
        const number = (formObject(event).number ?? "").trim();
        form.reset();
        if (!number) return;
        if (!isListed(number)) {
          return setLast({ number, problem: "ليست في ما خرج إليكم. ضعها جانباً واتصل بنا" });
        }
        setLast({ number, problem: isTicked(number) ? "معلَّمة من قبل" : null });
        onScan(number);
      }}
    >
      <div className="flex items-end gap-2.5">
        <div className="min-w-0 flex-1">
          <TextField
            label="امسح الملصق أو اكتب الرقم"
            name="number"
            inputMode="numeric"
            dir="ltr"
            autoComplete="off"
            autoFocus
          />
        </div>
        <Button type="submit" variant="secondary">
          <ScanBarcode aria-hidden className="size-5" />
          علّمها
        </Button>
      </div>
      <p role="status">
        {last && (
          <span className={last.problem ? "font-semibold text-bad" : "font-semibold text-good"}>
            <bdi>{last.number}</bdi>: {last.problem ?? "علّمناها"}
          </span>
        )}
      </p>
    </form>
  );
}
