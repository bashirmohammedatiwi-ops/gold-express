import { LABELS_BY_NUMBER, type Opening, type OpeningScan } from "@dahab/shared";
import { useRef, useState } from "react";
import type { ScanShown } from "@/features/scan/use-scanner";
import { api, RequestError } from "@/lib/api";
import { playResult } from "@/lib/sound";

interface Place {
  branchId: number;
  courierId: string | null;
  /** ما مُسح قبل فتح الشاشة */
  scans: Opening["scans"];
}

/** قطع ليلة النقل بترتيب مسحها. ما لم يصل السيرفر يظهر أحمر ليُمسح ثانية، والتكرار لا يُحسب مرتين */
export function useOpeningScanner({ branchId, courierId, scans }: Place) {
  const [last, setLast] = useState<ScanShown>();
  /** المعزولة ليست من شحنات الملف، فتُعدّ وحدها */
  const [count, setCount] = useState({ found: scans.scanned, isolated: scans.isolated });
  /** أرقام ما مُسح ولم يُطبع ملصقه، بترتيب الكومة. من يمسح القطعة ثانية يريد ملصقها ثانية */
  const [unprinted, setUnprinted] = useState<string[]>([]);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const show = (code: string, ok: boolean, message: string) => {
    setLast({ ok, reason: ok ? null : "refused", message, code, place: null, count: 0 });
    playResult(ok);
  };
  const send = async (code: string) => {
    try {
      const { result, isAgain, number, recipientName, message } = await api<OpeningScan>(
        "/opening-scans",
        { method: "POST", body: { code, branchId, courierId } },
      );
      const isKnown = result === "in_file";
      if (!isAgain) {
        setCount(({ found, isolated }) =>
          isKnown ? { found: found + 1, isolated } : { found, isolated: isolated + 1 },
        );
      }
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
