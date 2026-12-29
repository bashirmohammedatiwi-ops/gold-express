import { MOST_BULK, type ParcelChoice, type Picked } from "@dahab/shared";
import { useEffect, useRef, useState } from "react";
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

const keyOf = (courierId: string, day: string) => `picks:${courierId}:${day}`;
function saved(key: string): Picks {
  try {
    return JSON.parse(sessionStorage.getItem(key) ?? "null") ?? NOTHING;
  } catch {
    // متصفح يمنع التخزين: تبقى القائمة في الذاكرة وحدها
    return NOTHING;
  }
}
function save(key: string, picks: Picks): void {
  try {
    sessionStorage.setItem(key, JSON.stringify(picks));
  } catch {
    // لا مكان في الجهاز: لا نوقف المسح لأجله
  }
}

/** قائمة تُجمع بالمسح لمندوب واحد. لا يُسند منها شيء حتى تُعتمد، وتبقى إذا أُعيد فتح الصفحة */
export function usePicker({ courierId, day }: { courierId: string; day: string }) {
  const key = keyOf(courierId, day);
  const [picks, setPicks] = useState(() => saved(key));
  const [last, setLast] = useState<ScanShown>();
  const [choices, setChoices] = useState<ParcelChoice[]>();
  // المسحة التالية تعرف ما قبلها قبل أن تُرسم الشاشة
  const now = useRef(picks);
  const queue = useRef<Promise<void>>(Promise.resolve());
  useEffect(() => save(key, picks), [key, picks]);

  const change = (next: Picks) => {
    now.current = next;
    setPicks(next);
  };
  const show = (code: string, ok: boolean, message: string) => {
    setLast({ ok, reason: ok ? null : "refused", message, code, place: null, count: 0 });
    playResult(ok);
  };
  const refuse = (code: string, message: string) => {
    const others = now.current.refused.filter((one) => one.code !== code);
    change({ ...now.current, refused: [{ code, message }, ...others] });
    show(code, false, message);
  };

  const send = async (code: string) => {
    const { picked, refused } = now.current;
    if (picked.length >= MOST_BULK) {
      return show(code, false, `وصلت ${MOST_BULK}. اعتمدها ثم أكمل`);
    }
    try {
      const { number, name, answer, message, choices } = await api<Picked>("/dispatch/pick", {
        method: "POST",
        body: { courierId, day, code, picked: picked.length },
      });
      if (choices) {
        setChoices(choices);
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
      show(code, false, error instanceof RequestError ? error.message : "لم تُسجل. امسحها ثانية");
    }
  };
  return {
    ...picks,
    last,
    choices,
    forgetChoices: () => setChoices(undefined),
    scan: (code: string) => {
      queue.current = queue.current.then(() => send(code));
    },
    /** أُسندت، أو مُسحت بالخطأ */
    drop: (done: readonly string[]) =>
      change({
        ...now.current,
        picked: now.current.picked.filter(({ number }) => !done.includes(number)),
      }),
  };
}
