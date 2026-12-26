import { LABELS_BY_NUMBER, type OpeningScan } from "@dahab/shared";
import { useRef, useState } from "react";
import type { ScanShown } from "@/features/scan/use-scanner";
import { api, RequestError } from "@/lib/api";
import { playResult } from "@/lib/sound";

interface Place {
  branchId: number;
  courierId: string | null;
}

/** قطع ليلة النقل بترتيب مسحها. ما لم يصل السيرفر يظهر أحمر ليُمسح ثانية، والتكرار لا يُحسب مرتين */
export function useOpeningScanner({ branchId, courierId }: Place) {
  const [last, setLast] = useState<ScanShown>();
  const [count, setCount] = useState(0);
  /** أرقام ما مُسح ولم يُطبع ملصقه، بترتيب الكومة. من يمسح القطعة ثانية يريد ملصقها ثانية */
  const [unprinted, setUnprinted] = useState<string[]>([]);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const show = (code: string, ok: boolean, message: string) => {
    setLast({ ok, message, code, place: null, count: 0 });
    playResult(ok);
  };
  const send = async (code: string) => {
    try {
      const { result, isAgain, number, recipientName, message } = await api<OpeningScan>(
        "/opening-scans",
        { method: "POST", body: { code, branchId, courierId } },
      );
      const isKnown = result === "in_file";
      if (!isAgain) setCount((before) => before + 1);
      if (isKnown && number) {
        setUnprinted((before) => (before.includes(number) ? before : [...before, number]));
      }
      show(
        number ? `${code} · ${number}` : code,
        isKnown,
        isKnown
          ? [isAgain ? "مُسحت من قبل" : message, recipientName].filter(Boolean).join("، ")
          : message,
      );
    } catch (error) {
      const reason = error instanceof RequestError ? error.message : "لم تُحفظ المسحة";
      show(code, false, reason);
    }
  };
  const scan = (code: string) => {
    queue.current = queue.current.then(() => send(code));
  };
  const toPrint = unprinted.slice(0, LABELS_BY_NUMBER);
  const printed = () => setUnprinted((before) => before.filter((one) => !toPrint.includes(one)));
  return { last, count, scan, toPrint, printed };
}
