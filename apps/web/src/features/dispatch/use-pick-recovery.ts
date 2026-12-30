import { MOST_BULK } from "@dahab/shared";
import { useLayoutEffect, useRef, useState } from "react";
import { api, RequestError } from "@/lib/api";
import { useMe } from "@/lib/queries";
import type { PickedOne } from "./use-picker";

type Item = { number: string; requestId: string };
type Options = {
  storageKey: string;
  courierId: string;
  day: string;
  picked: readonly PickedOne[];
  drop: (numbers: readonly string[]) => void;
  lock: () => void;
};

// لا نخزن أسماء أو موافقات أو سبباً، ولا نعيد التنفيذ من التخزين.
function read(key: string, picked: readonly PickedOne[]): Item[] {
  try {
    const items: unknown = JSON.parse(sessionStorage.getItem(key) ?? "null");
    if (!Array.isArray(items) || !items.length || items.length > MOST_BULK) return [];
    const numbers = new Set(picked.map((p) => p.number));
    const ids = new Set<string>();
    const result: Item[] = [];
    for (const { number, requestId } of items) {
      if (
        !numbers.delete(number) ||
        number.length > 40 ||
        typeof requestId !== "string" ||
        !/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i.test(requestId) ||
        ids.has(requestId.toLowerCase())
      )
        return [];
      ids.add(requestId.toLowerCase());
      result.push({ number, requestId });
    }
    return result;
  } catch {
    return [];
  }
}

/** جلسة المسح مرتبطة بالحساب والتغطية والفرع والمندوب واليوم. */
export function usePickRecovery({ storageKey, courierId, day, picked, drop, lock }: Options) {
  const expectedUserId = useMe().id;
  const key = `assignment:${storageKey}`;
  const [pending, setPending] = useState(() => read(key, picked));
  const current = useRef(pending);
  const [stored, setStored] = useState(true);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [matched, setMatched] = useState<string[]>();
  const running = useRef<AbortController | null>(null);
  const live = useRef(true);
  useLayoutEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
      running.current?.abort();
    };
  }, []);
  const remember = (items: Item[]) => {
    current.current = items;
    try {
      sessionStorage.setItem(key, JSON.stringify(items));
      setStored(true);
    } catch {
      setStored(false);
    }
  };
  const restore = () => {
    if (!current.current.length) return false;
    setPending(current.current);
    setMatched(undefined);
    setError(null);
    return true;
  };
  const clear = (items: Item[]) => {
    if (!live.current || current.current !== items) return false;
    current.current = [];
    try {
      sessionStorage.removeItem(key);
      setStored(true);
    } catch {
      setStored(false);
    }
    return true;
  };
  const check = async () => {
    if (!live.current || running.current || !pending.length) return;
    const controller = new AbortController();
    running.current = controller;
    setError(null);
    setChecking(true);
    setMatched(undefined);
    try {
      const { confirmed } = await api<{ confirmed: string[] }>("/dispatch/pick-status", {
        method: "POST",
        signal: controller.signal,
        body: { expectedUserId, day, courierId, items: pending },
      });
      if (controller.signal.aborted) return;
      const requested = new Set(pending.map((i) => i.number));
      if (!Array.isArray(confirmed) || confirmed.some((n) => !requested.delete(n)))
        throw new Error();
      setMatched(confirmed);
    } catch (reason) {
      if (controller.signal.aborted) return;
      if (
        reason instanceof RequestError &&
        ([401, 403, 404].includes(reason.status) || reason.code === "work_changed")
      )
        return lock();
      setError("تعذّر التحقق من الإسناد. بقيت القائمة كما هي، حاول مجدداً.");
    } finally {
      running.current = null;
      if (!controller.signal.aborted) setChecking(false);
    }
  };
  const review = () => {
    if (!matched || running.current || !clear(pending)) return;
    drop(matched);
    setPending([]);
    setMatched(undefined);
  };
  return {
    pending: pending.length,
    checked: matched !== undefined,
    confirmed: matched?.length ?? 0,
    remaining: pending.length - (matched?.length ?? 0),
    checking,
    stored,
    error,
    remember,
    clear,
    restore,
    check,
    review,
  };
}
