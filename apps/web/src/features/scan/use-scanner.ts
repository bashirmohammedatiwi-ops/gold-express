import type { ParcelChoice, Scan, ScanCounters, ScanResult } from "@dahab/shared";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, RequestError } from "@/lib/api";
import { useMe } from "@/lib/queries";
import { playResult } from "@/lib/sound";
import { forgetWaiting, keepWaiting, readWaiting, type WaitingScan } from "./waiting-scans";

export type ScanShown = Pick<Scan, "ok" | "message" | "place" | "count" | "code">;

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
          setCounters(result.counters);
          return playResult(result.scan.ok);
        } catch (error) {
          if (!isTemporary(error)) {
            setOffline(false);
            setLast({
              ok: false,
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
    (code: string, typedReason?: string) => {
      const entry = { requestId: crypto.randomUUID(), code, ...(typedReason && { typedReason }) };
      keepWaiting(userId, sessionId, entry);
      enqueue(entry);
    },
    [enqueue, userId, sessionId],
  );

  const forgetChoices = useCallback(() => setChoices(undefined), []);

  return { last, counters, choices, forgetChoices, pending, offline, scan };
}
