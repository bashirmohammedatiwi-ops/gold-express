import type { CarrierScanned } from "@dahab/shared";
import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { api, RequestError } from "@/lib/api";
import { formatNumber } from "@/lib/format";
import { playResult } from "@/lib/sound";

/** نسلّمها، أو نستلم منها ما رجع */
export type CarrierScanWay = "scan" | "returns";
export interface CarrierScanShown {
  ok: boolean;
  text: string;
}

/** قطع بترتيب مسحها، كل واحدة بعد جواب ما قبلها */
export function useCarrierScanner(id: number, branchId: number, way: CarrierScanWay) {
  const client = useQueryClient();
  const [last, setLast] = useState<CarrierScanShown>();
  const queue = useRef<Promise<void>>(Promise.resolve());
  const show = (ok: boolean, text: string) => {
    setLast({ ok, text });
    playResult(ok);
  };
  const send = async (code: string) => {
    const path = `/carriers/${id}/${way}`;
    try {
      const options = { method: "POST", body: { branchId, code } };
      if (way === "scan") {
        const { parcel } = await api<CarrierScanned>(path, options);
        const { recipientName, areaName, codAmount } = parcel;
        show(true, [recipientName, areaName, formatNumber(codAmount)].filter(Boolean).join("، "));
      } else {
        const { number } = await api<{ number: string }>(path, options);
        show(true, `${number} رجعت إلى مخزننا`);
      }
    } catch (error) {
      show(false, `${code}: ${error instanceof RequestError ? error.message : "لم تُحفظ المسحة"}`);
    }
    await client.invalidateQueries({ queryKey: ["carriers", id] });
  };
  const scan = (code: string) => {
    queue.current = queue.current.then(() => send(code));
  };
  return { last, scan };
}
