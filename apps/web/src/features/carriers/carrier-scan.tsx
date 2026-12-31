"use client";
import { Keyboard, ScanBarcode } from "lucide-react";
import { useState } from "react";
import {
  Button,
  Dialog,
  FormActions,
  Notice,
  Panel,
  PanelTitle,
  TextField,
  Toggle,
} from "@/components/ui";
import { CameraScan } from "@/features/scan/camera-scan";
import { ScannerInput } from "@/features/scan/scanner-input";
import { useFilters } from "@/lib/filters";
import { formObject } from "@/lib/form";
import { type CarrierScanWay, useCarrierScanner } from "./use-carrier-scanner";

/** نسلّمها لها أو رجعت منها، بالماسح أو بالكتابة */
export function CarrierScan({ id, branchId }: { id: number; branchId: number }) {
  const [{ way: asked }, setFilters] = useFilters("way");
  const way: CarrierScanWay = asked === "returns" ? "returns" : "scan";
  const setWay = (next: CarrierScanWay) => setFilters({ way: next === "scan" ? "" : next });
  const [typing, setTyping] = useState(false);
  const { last, scan } = useCarrierScanner(id, branchId, way);
  return (
    <Panel>
      <PanelTitle
        aside={
          <div className="flex gap-2">
            <Toggle pressed={way === "scan"} onChange={() => setWay("scan")}>
              نسلّمها
            </Toggle>
            <Toggle pressed={way === "returns"} onChange={() => setWay("returns")}>
              رجعت منها
            </Toggle>
          </div>
        }
      >
        {way === "scan" ? "امسح ما تسلّمه" : "امسح ما أعادته"}
      </PanelTitle>
      <div className="flex flex-col gap-4 px-5 pb-5">
        <div className="grid min-h-40 place-items-center rounded-panel bg-hero on-blue">
          <ScanBarcode aria-hidden className="size-20" />
        </div>
        <div role="status">
          {last ? (
            <Notice tone={last.ok ? "good" : "bad"}>{last.text}</Notice>
          ) : (
            <Notice tone="neutral">الماسح جاهز. يُقبل ملصقنا، ورقمها إن وُجد.</Notice>
          )}
        </div>
        <CameraScan paused={typing} onScan={scan} className="max-w-none" />
        <Button variant="secondary" onClick={() => setTyping(true)}>
          <Keyboard aria-hidden className="size-5" />
          اكتب الرقم
        </Button>
        <ScannerInput paused={typing} onScan={scan} onTyped={scan} />
      </div>
      {typing && (
        <Dialog title="كتابة الرقم" onClose={() => setTyping(false)}>
          <form
            onSubmit={(event) => {
              scan(formObject(event).code ?? "");
              setTyping(false);
            }}
            className="grid gap-4"
          >
            <TextField
              label="رقم الشحنة"
              name="code"
              dir="ltr"
              autoFocus
              required
              autoComplete="off"
            />
            <FormActions
              save={{ error: null, isPending: false }}
              label="سجّلها"
              onCancel={() => setTyping(false)}
            />
          </form>
        </Dialog>
      )}
    </Panel>
  );
}
