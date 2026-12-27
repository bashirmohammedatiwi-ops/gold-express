"use client";

import { type CarrierBatch, counted } from "@dahab/shared";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  Button,
  Dialog,
  Dot,
  FormActions,
  Notice,
  Panel,
  PanelTitle,
  Row,
  Rows,
  TextField,
} from "@/components/ui";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { formatNumber } from "@/lib/format";
import { useSave } from "@/lib/queries";

/** ما في القائمة الآن. ما أُخرج منها يرجع إلى رفه */
export function CarrierOpenBatch({ batch }: { batch: CarrierBatch }) {
  const [giving, setGiving] = useState(false);
  const putBack = useSave((number: string) =>
    api(`/carrier-batches/${batch.id}/put-back`, { method: "POST", body: { number } }),
  );
  return (
    <Panel waiting>
      <PanelTitle>في القائمة</PanelTitle>
      <Rows>
        {batch.parcels.map(({ number, recipientName, areaName, codAmount, sendError }) => (
          <Row
            key={number}
            mark={<Dot tone={sendError ? "warn" : "good"} />}
            title={recipientName ?? number}
            detail={[number, areaName, formatNumber(codAmount), sendError]
              .filter(Boolean)
              .join("، ")}
            aside={
              <Button
                variant="quiet"
                aria-label={`أخرج ${number} من القائمة`}
                busy={putBack.isPending && putBack.variables === number}
                onClick={() => putBack.mutate(number)}
              >
                أخرجها
              </Button>
            }
          />
        ))}
      </Rows>
      {putBack.error && <Notice tone="bad">{putBack.error.message}</Notice>}
      <div className="p-5 pt-2">
        <Button variant="gold" size="main" className="w-full" onClick={() => setGiving(true)}>
          سلّمت {counted(batch.parcels.length, "shipment", "object")}
        </Button>
      </div>
      {giving && <GiveDialog batch={batch} onClose={() => setGiving(false)} />}
    </Panel>
  );
}

function GiveDialog({ batch, onClose }: { batch: CarrierBatch; onClose: () => void }) {
  const router = useRouter();
  const give = useSave((receiverName: string | undefined) =>
    api(`/carrier-batches/${batch.id}/give`, { method: "POST", body: { receiverName } }),
  );
  return (
    <Dialog
      title={`سلّمت ${counted(batch.parcels.length, "shipment", "object")}`}
      description="تبقى بعهدتنا حتى تؤكد الشركة العدد"
      onClose={onClose}
    >
      <form
        onSubmit={(event) =>
          give.mutate(formObject(event).receiverName, {
            onSuccess: () => router.push(`/carriers/${batch.carrierId}/batches/${batch.id}`),
          })
        }
        className="grid gap-4"
      >
        <TextField label="اسم مندوب الشركة الذي استلمها" name="receiverName" required />
        <FormActions save={give} label="خرجت معه" onCancel={onClose} />
      </form>
    </Dialog>
  );
}
