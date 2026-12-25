import type { Scan, ScanCounters, ScanResult } from "@dahab/shared";
import { useCallback, useRef, useState } from "react";
import { api, RequestError } from "@/lib/api";
import { playResult } from "@/lib/sound";

interface Entry {
  requestId: string;
  code: string;
  typedReason?: string;
}
type Shown = Pick<Scan, "ok" | "message" | "place" | "count" | "code">;

const RETRY_AFTER = 2_000;
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
/** انقطاع أو خلل مؤقت في السيرفر: المسحة نفسها تُعاد برقمها، فلا تُحسب مرتين */
const isTemporary = (error: unknown): boolean =>
  error instanceof RequestError && (error.status === 0 || error.status >= 500);

/** يرسل المسحات بالترتيب. الموظف يمسح أسرع من الشبكة، فلا ينتظر ولا تضيع مسحة */
export function useScanner(sessionId: number) {
  const [last, setLast] = useState<Shown>();
  const [counters, setCounters] = useState<ScanCounters>();
  const [pending, setPending] = useState(0);
  const [offline, setOffline] = useState(false);
  const queue = useRef<Promise<void>>(Promise.resolve());

  const send = useCallback(
    async (entry: Entry): Promise<void> => {
      const body = entry;
      for (;;) {
        try {
          const result = await api<ScanResult>(`/scan-sessions/${sessionId}/scans`, {
            method: "POST",
            body,
          });
          setOffline(false);
          setLast(result.scan);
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

  const scan = useCallback(
    (code: string, typedReason?: string) => {
      const entry = { requestId: crypto.randomUUID(), code, ...(typedReason && { typedReason }) };
      setPending((count) => count + 1);
      queue.current = queue.current
        .then(() => send(entry))
        .finally(() => setPending((count) => count - 1));
    },
    [send],
  );

  return { last, counters, pending, offline, scan };
}
