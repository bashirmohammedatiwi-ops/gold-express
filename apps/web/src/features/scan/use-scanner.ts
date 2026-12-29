import type { OtherTrip, ParcelChoice, Scan, ScanCounters, ScanResult } from "@dahab/shared";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, RequestError } from "@/lib/api";
import { useMe } from "@/lib/queries";
import { playResult } from "@/lib/sound";
import { forgetWaiting, keepWaiting, readWaiting, type WaitingScan } from "./waiting-scans";

/** سؤال ينتظر جواب من يمسح: هي في رحلة أخرى */
export interface OtherTripAsked {
  code: string;
  message: string;
  trip: OtherTrip;
}
export type ScanShown = Pick<Scan, "ok" | "reason" | "message" | "place" | "count" | "code">;

const RETRY_AFTER = 2_000;
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
/** انقطاع أو خلل مؤقت في السيرفر: المسحة نفسها تُعاد برقمها، فلا تُحسب مرتين */
const isTemporary = (error: unknown): boolean =>
  error instanceof RequestError && (error.status === 0 || error.status >= 500);

/** يرسل المسحات بالترتيب. الموظف يمسح أسرع من الشبكة، فلا ينتظر ولا تضيع مسحة */
export function useScanner(sessionId: number) {
  const { id: userId } = useMe();
  const [last, setLast] = useState<ScanShown>();
  const [choices, setChoices] = useState<ParcelChoice[]>();
  // يمسح أسرع من الجواب: كل سؤال ينتظر دوره، ولا يمحوه ما مُسح بعده
  const [otherTrips, setOtherTrips] = useState<OtherTripAsked[]>([]);
  const [counters, setCounters] = useState<ScanCounters>();
  const [pending, setPending] = useState(0);
  const [offline, setOffline] = useState(false);
  const queue = useRef<Promise<void>>(Promise.resolve());

  const send = useCallback(
    async (entry: WaitingScan): Promise<void> => {
      for (;;) {
        try {
          const result = await api<ScanResult>(`/scan-sessions/${sessionId}/scans`, {
            method: "POST",
            body: entry,
          });
          setOffline(false);
          setLast(result.scan);
          setChoices(result.choices);
          if (result.otherTrip) {
            const { code, message } = result.scan;
            const asked = { code, message, trip: result.otherTrip };
            setOtherTrips((all) => [...all.filter((one) => one.code !== code), asked]);
          }
          setCounters(result.counters);
          return playResult(result.scan.ok);
        } catch (error) {
          if (!isTemporary(error)) {
            setOffline(false);
            setLast({
              ok: false,
              reason: "not_sent",
              message: error instanceof Error ? error.message : "لم تُحفظ المسحة",
              place: null,
              count: 0,
              code: entry.code,
            });
            return playResult(false);
          }
          setOffline(true);
          await wait(RETRY_AFTER);
        }
      }
    },
    [sessionId],
  );

  const enqueue = useCallback(
    (entry: WaitingScan) => {
      setPending((count) => count + 1);
      queue.current = queue.current
        .then(() => send(entry))
        .finally(() => {
          forgetWaiting(userId, sessionId, entry.requestId);
          setPending((count) => count - 1);
        });
    },
    [send, userId, sessionId],
  );
  // ما بقي من قبل إغلاق الصفحة يُرسل أولاً، وبترتيبه
  const isRestored = useRef(false);
  useEffect(() => {
    if (isRestored.current) return;
    isRestored.current = true;
    for (const entry of readWaiting(userId, sessionId)) enqueue(entry);
  }, [enqueue, userId, sessionId]);

  const scan = useCallback(
    (code: string, more: Pick<WaitingScan, "typedReason" | "otherTripId"> = {}) => {
      const entry = { requestId: crypto.randomUUID(), code, ...more };
      keepWaiting(userId, sessionId, entry);
      enqueue(entry);
    },
    [enqueue, userId, sessionId],
  );

  const forgetChoices = useCallback(() => setChoices(undefined), []);
  const forgetOtherTrip = useCallback(() => setOtherTrips((all) => all.slice(1)), []);

  return {
    ...{ last, counters, pending, offline, scan },
    ...{ choices, forgetChoices, otherTrip: otherTrips[0], forgetOtherTrip },
  };
}
