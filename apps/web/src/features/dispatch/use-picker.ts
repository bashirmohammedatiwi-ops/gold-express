import { MOST_BULK, type ParcelChoice, type Picked } from "@dahab/shared";
import { useLayoutEffect, useRef, useState } from "react";
import type { ScanShown } from "@/features/scan/use-scanner";
import { api, RequestError } from "@/lib/api";
import { playResult } from "@/lib/sound";

export interface Refused {
  code: string;
  message: string;
}
export interface PickedOne {
  number: string;
  name: string | null;
}
interface Picks {
  picked: PickedOne[];
  refused: Refused[];
}
const NOTHING: Picks = { picked: [], refused: [] };

function saved(key: string): Picks {
  try {
    const data = JSON.parse(sessionStorage.getItem(key) ?? "null");
    if (
      !data ||
      !Array.isArray(data.picked) ||
      !Array.isArray(data.refused) ||
      data.picked.length > MOST_BULK ||
      data.refused.length > MOST_BULK
    )
      return NOTHING;
    const valid = (value: unknown) =>
      typeof value === "string" && !!value.trim() && value.length <= 120;
    if (
      !data.picked.every(valid) ||
      new Set(data.picked).size !== data.picked.length ||
      !data.refused.every((one: Refused) => valid(one.code) && typeof one.message === "string")
    )
      return NOTHING;
    return {
      picked: data.picked.map((number: string) => ({ number, name: null })),
      refused: data.refused,
    };
  } catch {
    return NOTHING;
  }
}

function save(key: string, picks: Picks) {
  try {
    if (!picks.picked.length && !picks.refused.length) sessionStorage.removeItem(key);
    else
      sessionStorage.setItem(
        key,
        JSON.stringify({ picked: picks.picked.map((row) => row.number), refused: picks.refused }),
      );
    return true;
  } catch {
    try {
      sessionStorage.removeItem(key);
    } catch {
      /* التخزين معطل */
    }
    return false;
  }
}

/** قائمة تُجمع بالمسح لمندوب واحد. لا يُسند منها شيء حتى تُعتمد، وتبقى إذا أُعيد فتح الصفحة */
export function usePicker({
  courierId,
  day,
  storageKey: key,
}: {
  courierId: string;
  day: string;
  storageKey: string;
}) {
  const [picks, setPicks] = useState(() => saved(key));
  const [last, setLast] = useState<ScanShown>();
  const [choices, setChoices] = useState<ParcelChoice[][]>([]);
  const [pending, setPending] = useState(0);
  const [stored, setStored] = useState(true);
  const count = useRef(0);
  const session = useRef<AbortController | null>(null);
  useLayoutEffect(() => {
    const controller = new AbortController();
    session.current = controller;
    return () => controller.abort();
  }, []);
  // المسحة التالية تعرف ما قبلها قبل أن تُرسم الشاشة
  const now = useRef(picks);
  const queue = useRef<Promise<void>>(Promise.resolve());

  const change = (next: Picks) => {
    now.current = next;
    setStored(save(key, next));
    setPicks(next);
  };
  const show = (code: string, ok: boolean, message: string) => {
    setLast({ ok, reason: ok ? null : "refused", message, code, place: null, count: 0 });
    playResult(ok);
  };
  const refuse = (code: string, message: string) => {
    const others = now.current.refused.filter((one) => one.code !== code);
    change({ ...now.current, refused: [{ code, message }, ...others].slice(0, MOST_BULK) });
    show(code, false, message);
  };

  const send = async (code: string, signal: AbortSignal) => {
    if (signal.aborted) return;
    if (now.current.picked.length >= MOST_BULK) {
      return show(code, false, `وصلت ${MOST_BULK}. اعتمدها ثم أكمل`);
    }
    try {
      const { number, name, answer, message, choices } = await api<Picked>("/dispatch/pick", {
        method: "POST",
        signal,
        body: { courierId, day, code, picked: now.current.picked.length },
      });
      if (signal.aborted) return;
      const { picked, refused } = now.current;
      if (choices?.length) {
        setChoices((all) => [...all, choices]);
        return show(code, false, message ?? "");
      }
      if (!number || answer === "refused") return refuse(number ?? code, message ?? "");
      if (picked.some((one) => one.number === number))
        return show(number, false, "مسحتها قبل قليل");
      change({
        picked: [...picked, { number, name }],
        refused: refused.filter((one) => one.code !== number),
      });
      show(number, true, [message, name].filter(Boolean).join("، "));
    } catch (error) {
      if (signal.aborted) return;
      show(code, false, error instanceof RequestError ? error.message : "لم تُسجل. امسحها ثانية");
    }
  };
  return {
    ...picks,
    last,
    pending,
    stored,
    busy: () => count.current > 0,
    choices: pending ? undefined : choices[0],
    forgetChoices: () => setChoices((all) => all.slice(1)),
    scan: (code: string) => {
      const signal = session.current?.signal;
      if (!signal || signal.aborted) return;
      if (code.length > 120) return show("", false, "الرقم أطول من المسموح");
      setPending(++count.current);
      queue.current = queue.current
        .then(() => send(code, signal))
        .finally(() => {
          if (!signal.aborted) setPending(--count.current);
        });
    },
    /** أُسندت، أو مُسحت بالخطأ */
    drop: (done: readonly string[]) => {
      if (count.current || !done.length) return;
      // قد يكتمل الاعتماد بعد مغادرة الشاشة. لا نكتب لقطة قديمة فوق عمل أحدث.
      const detached = session.current?.signal.aborted;
      const current = detached ? saved(key) : now.current;
      const next = {
        ...current,
        picked: current.picked.filter(({ number }) => !done.includes(number)),
      };
      if (detached) save(key, next);
      else change(next);
    },
  };
}
