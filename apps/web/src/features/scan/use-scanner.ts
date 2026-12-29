import type { OtherTrip, ParcelChoice, Scan, ScanCounters, ScanResult } from "@dahab/shared";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, isOffline, RequestError } from "@/lib/api";
import { useMe } from "@/lib/queries";
import { playResult } from "@/lib/sound";
import { isWaitingScan, type WaitingScan, WaitingScans } from "./waiting-scans";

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
  isOffline(error) ||
  (error instanceof RequestError && (error.status === 429 || error.status >= 500));

/** يرسل المسحات بالترتيب. الموظف يمسح أسرع من الشبكة، فلا ينتظر ولا تضيع مسحة */
export function useScanner(sessionId: number) {
  const { id: userId } = useMe();
  const [last, setLast] = useState<ScanShown>();
  const [choices, setChoices] = useState<ParcelChoice[]>();
  // يمسح أسرع من الجواب: كل سؤال ينتظر دوره، ولا يمحوه ما مُسح بعده
  const [otherTrips, setOtherTrips] = useState<OtherTripAsked[]>([]);
  const [counters, setCounters] = useState<ScanCounters>();
  const [storage] = useState(() => new WaitingScans(userId, sessionId));
  const [{ pending, unsaved }, setProgress] = useState({ pending: 0, unsaved: 0 });
  const [unreadable, setUnreadable] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const controller = useRef(new AbortController());
  const sync = useCallback(() => setProgress(storage.sync()), [storage]);
  const [offline, setOffline] = useState(false);
  const queue = useRef<Promise<void>>(Promise.resolve());

  const send = useCallback(
    async (entry: WaitingScan, signal: AbortSignal): Promise<void> => {
      while (!signal.aborted) {
        try {
          const result = await api<ScanResult>(`/scan-sessions/${sessionId}/scans`, {
            method: "POST",
            body: { ...entry, expectedUserId: userId },
            signal,
          });
          if (signal.aborted) return;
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
          if (signal.aborted) return;
          if (
            error instanceof RequestError &&
            (error.status === 401 || error.status === 403 || error.code === "work_changed")
          ) {
            setBlocked(true);
            controller.current.abort();
            return;
          }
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
          if (!signal.aborted) sync();
        }
      }
    },
    [sessionId, sync, userId],
  );

  const enqueue = useCallback(
    (entry: WaitingScan, restoring = false) => {
      storage.add(entry);
      if (!restoring) sync();
      queue.current = queue.current.then(async () => {
        const signal = controller.current.signal;
        if (signal.aborted) return;
        await send(entry, signal);
        if (signal.aborted) return;
        storage.finish(entry.requestId);
        sync();
      });
    },
    [send, storage, sync],
  );
  // ما بقي من قبل إغلاق الصفحة يُرسل أولاً، وبترتيبه
  const isRestored = useRef(false);
  useEffect(() => {
    const current = new AbortController();
    controller.current = current;
    if (!isRestored.current) {
      isRestored.current = true;
      const entries = storage.restore();
      if (!entries) setUnreadable(true);
      else if (entries.length) {
        for (const entry of entries) enqueue(entry, true);
        sync();
      }
    }
    return () => current.abort();
  }, [enqueue, storage, sync]);
  useEffect(() => {
    if (!unsaved) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    const onBack = (event: NavigateEvent) => {
      if (
        event.navigationType !== "traverse" ||
        !event.cancelable ||
        new URL(event.destination.url).pathname === location.pathname
      )
        return;
      if (!window.confirm("توجد مسحات في هذه الصفحة فقط. إذا خرجت الآن قد تضيع. هل تخرج؟"))
        event.preventDefault();
    };
    const history = "navigation" in window ? navigation : undefined;
    window.addEventListener("beforeunload", warn);
    history?.addEventListener("navigate", onBack);
    return () => {
      window.removeEventListener("beforeunload", warn);
      history?.removeEventListener("navigate", onBack);
    };
  }, [unsaved]);

  const scan = useCallback(
    (code: string, more: Pick<WaitingScan, "typedReason" | "otherTripId"> = {}) => {
      if (controller.current.signal.aborted) return;
      const entry = { requestId: crypto.randomUUID(), code: code.trim(), ...more };
      if (!isWaitingScan(entry)) {
        setLast({
          ok: false,
          reason: "not_sent",
          message: "تحقّق من الرقم، الحد الأقصى 120 حرفاً",
          place: null,
          count: 0,
          code: "",
        });
        return playResult(false);
      }
      enqueue(entry);
    },
    [enqueue],
  );

  const [elsewhere, setElsewhere] = useState(false);
  const canFinish = useCallback(() => {
    const saved = storage.restore();
    if (!saved)
      return window.confirm(
        "تعذّرت قراءة المسحات المخزّنة. هل راجعت ما استلمه النظام وتريد الإنهاء؟",
      );
    setElsewhere(saved.length > 0);
    return saved.length === 0;
  }, [storage]);

  useEffect(() => {
    const check = (event: StorageEvent) => {
      if (!storage.matches(event.key)) return;
      const rows = storage.restore();
      setElsewhere(!!rows?.length && !pending);
      if (!rows) setUnreadable(true);
      if (pending) sync();
    };
    window.addEventListener("storage", check);
    return () => window.removeEventListener("storage", check);
  }, [pending, storage, sync]);

  const forgetChoices = useCallback(() => setChoices(undefined), []);
  const forgetOtherTrip = useCallback(() => setOtherTrips((all) => all.slice(1)), []);

  return {
    ...{
      last,
      counters,
      pending,
      unsaved,
      unreadable,
      blocked,
      offline,
      scan,
      canFinish,
      elsewhere,
    },
    ...{ choices, forgetChoices, otherTrip: otherTrips[0], forgetOtherTrip },
  };
}
