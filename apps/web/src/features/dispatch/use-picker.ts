import {
  MOST_BULK,
  normalizeCode,
  OUR_NUMBER,
  type ParcelChoice,
  type Picked,
} from "@dahab/shared";
import { useLayoutEffect, useRef, useState } from "react";
import type { ScanShown } from "@/features/scan/use-scanner";
import { api, RequestError } from "@/lib/api";
import { useMe } from "@/lib/queries";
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

const plain = (code: string) =>
  code.startsWith(OUR_NUMBER) ? code.slice(OUR_NUMBER.length) : code;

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
    const accepted = new Set<string>(data.picked);
    return {
      picked: data.picked.map((number: string) => ({ number, name: null })),
      refused: data.refused.filter(
        ({ code }: Refused) => !accepted.has(plain(normalizeCode(code))),
      ),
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
  const expectedUserId = useMe().id;
  const [locked, setLocked] = useState(false);
  const verifying = useRef(new Set<string>());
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
  const lock = () => {
    session.current?.abort();
    setLocked(true);
  };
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
  const refuse = (code: string, message: string, number?: string | null) => {
    const canonical = number || plain(code);
    const picked = now.current.picked.filter((one) => one.number !== canonical);
    const others = now.current.refused.filter(
      (one) =>
        one.code !== code &&
        (!canonical || (one.code !== canonical && one.code !== OUR_NUMBER + canonical)),
    );
    if (number) code = number;
    change({ picked, refused: [{ code, message }, ...others].slice(0, MOST_BULK) });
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
        body: { courierId, day, code, expectedUserId, picked: now.current.picked.length },
      });
      if (signal.aborted) return;
      const { picked, refused } = now.current;
      if (choices?.length) {
        setChoices((all) => [...all, choices]);
        return show(code, false, message ?? "");
      }
      if (!number || answer === "refused")
        return refuse(code, message || "تعذّر قبول الشحنة", number);
      const remaining = refused.filter(
        (one) => one.code !== number && one.code !== code && one.code !== OUR_NUMBER + number,
      );
      if (picked.some((one) => one.number === number)) {
        if (remaining.length !== refused.length) change({ picked, refused: remaining });
        return show(number, false, "مسحتها قبل قليل");
      }
      change({ picked: [...picked, { number, name }], refused: remaining });
      show(number, true, [message, name].filter(Boolean).join("، "));
    } catch (error) {
      if (signal.aborted) return;
      if (
        error instanceof RequestError &&
        ([401, 403].includes(error.status) || error.code === "work_changed")
      )
        return lock();
      // انقطاع الرد ليس رفضاً لشحنة قُبلت سابقاً. تبقى في القائمة إلى أن تُراجع عند الاعتماد.
      if (now.current.picked.some((one) => one.number === plain(code)))
        return show(code, false, "تعذّر التحقق مجدداً. بقيت الشحنة في القائمة.");
      refuse(
        code,
        error instanceof RequestError && error.status > 0 && error.status < 500
          ? error.message
          : "تعذّر التحقق. امسحها ثانية",
      );
    }
  };
  return {
    ...picks,
    locked,
    lock,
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
      code = normalizeCode(code);
      if (!code) return;
      // قد يشير وصل التاجر نفسه إلى عدة طرود، ندمج فقط تكرار رقمنا الصريح أثناء انتظاره.
      const explicit = code.startsWith(OUR_NUMBER) && code.length > 1;
      if (explicit && verifying.current.has(code)) return;
      if (explicit) verifying.current.add(code);
      setPending(++count.current);
      queue.current = queue.current
        .then(() => send(code, signal))
        .finally(() => {
          if (explicit) verifying.current.delete(code);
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
