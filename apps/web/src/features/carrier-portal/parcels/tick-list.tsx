"use client";

import { MOST_BULK, type PortalParcel, type PortalReceived } from "@dahab/shared";
import { useInfiniteQuery } from "@tanstack/react-query";
import { ScanBarcode } from "lucide-react";
import { useState } from "react";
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
import { CameraScan } from "@/features/scan/camera-scan";
import { formObject } from "@/lib/form";
import { useSave } from "@/lib/queries";
import { playResult } from "@/lib/sound";
import { type portalParcelsQuery, useCarrierUser } from "../queries";

export type Refused = PortalReceived["refused"];

/**
 * يعدّون ما أمامهم ويعلّمونه بالماسح أو بأيديهم، ثم يضغطون مرة. ما لم يُعلَّم لا يُرسل، فلا يُضغط
 * «الكل» بلا عد. لما يستلمونه منا، ولما يعيدونه إلينا.
 */
export function TickList<Result>({
  query: options,
  title,
  about,
  words,
  send,
  onDone,
}: {
  query: ReturnType<typeof portalParcelsQuery>;
  title: string;
  about: (parcel: PortalParcel) => string;
  words: {
    empty: string;
    /** مسح ما ليس في القائمة */
    notHere: string;
    /** قبل أن يُعلَّم شيء */
    tickFirst: string;
    save: (count: number) => string;
  };
  send: (numbers: readonly string[]) => Promise<Result>;
  onDone: (result: Result) => void;
}) {
  const { mayTell } = useCarrierUser();
  const query = useInfiniteQuery(options);
  const parcels = query.data?.pages.flatMap((page) => page.items) ?? [];
  const [ticked, setTicked] = useState<readonly string[]>([]);
  const save = useSave(send);
  const listed = parcels.map(({ number }) => number);
  // ما سجله زميل قبل لحظة خرج من القائمة
  const chosen = query.hasNextPage ? ticked : ticked.filter((number) => listed.includes(number));
  const tick = (number: string, on: boolean) =>
    setTicked((before) => [...before.filter((one) => one !== number), ...(on ? [number] : [])]);
  const isWorking = mayTell && parcels.length > 0;
  return (
    <>
      {isWorking && (
        <Scan
          find={(code) => onList(listed, code) ?? (query.hasNextPage ? code : undefined)}
          isTicked={(number) => ticked.includes(number)}
          notHere={words.notHere}
          onScan={(number) => tick(number, true)}
        />
      )}
      <Panel waiting={parcels.length > 0}>
        <PanelTitle
          aside={
            isWorking &&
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
          {title}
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
              detail={<span className="block ps-7.5">{about(parcel)}</span>}
            />
          ))}
        </Rows>
        <ListState query={query} empty={parcels.length === 0} emptyText={words.empty} />
        <LoadMore query={query} />
        {isWorking && (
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
                  onSuccess: (result) => {
                    onDone(result);
                    setTicked([]);
                  },
                })
              }
            >
              {chosen.length === 0 ? words.tickFirst : words.save(chosen.length)}
            </Button>
          </StickyBar>
        )}
      </Panel>
    </>
  );
}

/** ما رجع من شحنة أخذ الزبون بعضها يحمل ملصقها هي */
const onList = (listed: readonly string[], code: string): string | undefined =>
  listed.find((number) => number === code) ??
  listed.find((number) => number.startsWith(`${code}-R`));

/** السيرفر يأخذ مئة في كل مرة */
export async function inHundreds<Result extends { refused: Refused }>(
  numbers: readonly string[],
  send: (some: readonly string[]) => Promise<Result>,
): Promise<Result[]> {
  const all: Result[] = [];
  for (let from = 0; from < numbers.length; from += MOST_BULK) {
    all.push(await send(numbers.slice(from, from + MOST_BULK)));
  }
  return all;
}

/** ما سُجل، وما لم يُسجل ولماذا */
export function TickResult({ done, refused }: { done: string | null; refused: Refused }) {
  return (
    <>
      {done && <Notice tone="good">{done}</Notice>}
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
  find,
  isTicked,
  notHere,
  onScan,
}: {
  find: (code: string) => string | undefined;
  isTicked: (number: string) => boolean;
  notHere: string;
  onScan: (number: string) => void;
}) {
  const [last, setLast] = useState<{ number: string; problem: string | null }>();
  const read = (code: string) => {
    const number = find(code);
    const problem = number ? (isTicked(number) ? "معلَّمة من قبل" : null) : notHere;
    setLast({ number: number ?? code, problem });
    playResult(problem === null);
    if (number) onScan(number);
  };
  return (
    <form
      className="grid gap-2 sm:max-w-lg"
      onSubmit={(event) => {
        const form = event.currentTarget;
        const code = (formObject(event).number ?? "").trim();
        form.reset();
        if (code) read(code);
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
      <CameraScan onScan={read} />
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
