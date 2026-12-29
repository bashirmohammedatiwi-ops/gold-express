"use client";

import {
  type AssignQuestion,
  BULK_ACTIONS,
  type BulkAction,
  type BulkResult,
  counted,
} from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import {
  Button,
  CopyButton,
  Dialog,
  FormActions,
  FormError,
  fieldErrors,
  TextArea,
} from "@/components/ui";
import { api } from "@/lib/api";
import { formatNumber } from "@/lib/format";
import { useSave } from "@/lib/queries";
import { BulkAnswer } from "./bulk-answer";
import { groupsOf } from "./bulk-groups";
import { CourierChoice } from "./courier-choice";

const EFFECTS: Record<Exclude<BulkAction, "assign">, string> = {
  confirm_return: "تصير راجعة إلى تاجرها، ولا تخرج إلى الزبون بعدها",
  resend: "تعود إلى طريق الزبون، وتُوزع من جديد",
  cancel: "تُلغى قبل أن نستلمها، ولا رجوع عن الإلغاء",
};

/** معاينة العمل على كل المحدد ثم تنفيذه. ما نجح يخرج من التحديد، ويبقى ما لم يتغير */
export function BulkDialog({
  action,
  numbers,
  courierId: chosenBefore,
  day,
  onDone,
  onClose,
}: {
  action: BulkAction;
  numbers: readonly string[];
  /** اختير قبل فتحها، في شاشة المسح */
  courierId?: string;
  /** اليوم الذي نوزع له. بدونه اليوم */
  day?: string;
  onDone: (changed: string[]) => void;
  onClose: () => void;
}) {
  // رقم لكل شحنة طول النافذة: إعادة الإرسال بعد انقطاع لا تنفذ مرتين
  const [items, setItems] = useState(() =>
    numbers.map((number) => ({ number, requestId: crypto.randomUUID() })),
  );
  const [courierId, setCourierId] = useState(chosenBefore ?? "");
  const [accepted, setAccepted] = useState<readonly AssignQuestion[]>([]);
  const [note, setNote] = useState("");
  const body = { action, items, accepted, day, ...(courierId && { courierId }) };
  const save = useSave((input: typeof body & { note: string }) =>
    api<BulkResult>("/shipments/bulk", { method: "POST", body: input }),
  );
  const done = save.data;
  const preview = useQuery({
    queryKey: ["bulk-preview", body] as const,
    queryFn: () => api<BulkResult>("/shipments/bulk/preview", { method: "POST", body }),
    enabled: !save.isPending && !done && (action !== "assign" || courierId !== ""),
    // تبقى الأسئلة ظاهرة أثناء مراجعة الإجابات للمندوب نفسه فقط.
    placeholderData: (previous, query) =>
      query?.queryKey[1].items === items && query.queryKey[1].courierId === courierId
        ? previous
        : undefined,
    // نتيجتها حال الشحنات الآن
    gcTime: 0,
  });
  const result = done ?? preview.data;
  const ready = preview.data?.items.filter(({ outcome }) => outcome === "changes").length ?? 0;
  const reviewing = preview.isFetching || preview.isPlaceholderData || !preview.isSuccess;
  const left = done && leftAfter(done);
  const accept = (question: AssignQuestion, on: boolean) =>
    setAccepted(on ? [...accepted, question] : accepted.filter((one) => one !== question));
  const { label } = BULK_ACTIONS[action];
  const errors = fieldErrors(save.error);

  return (
    <Dialog
      dismissable={!save.isPending}
      title={label}
      description={counted(items.length, "shipment")}
      onClose={onClose}
    >
      <form
        className="grid gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (done || save.isPending || reviewing || ready === 0) return;
          save.mutate(
            { ...body, note },
            {
              onSuccess: ({ items: after }) =>
                onDone(
                  after.filter(({ outcome }) => outcome === "changes").map(({ number }) => number),
                ),
            },
          );
        }}
      >
        <fieldset className="grid min-w-0 gap-4" disabled={save.isPending}>
          {action === "assign" && !chosenBefore && !done && (
            <CourierChoice
              value={courierId}
              onChange={(id) => {
                setAccepted([]);
                setCourierId(id);
              }}
            />
          )}
          {!done && <FormError error={preview.error} />}
          {!done && preview.isFetching && !preview.data && (
            <p className="text-muted">نفحص كل شحنة…</p>
          )}
          {result && (
            <BulkAnswer
              result={result}
              isDone={done !== undefined}
              effect={
                action === "assign" ? <LoadAfter courier={result.courier} /> : EFFECTS[action]
              }
              accepted={accepted}
              onAccept={accept}
            />
          )}
          {action !== "assign" && !done && ready > 0 && (
            <TextArea
              label="السبب"
              name="note"
              required
              value={note}
              onChange={(event) => setNote(event.target.value)}
              hint="يبقى في سجل كل شحنة باسمك"
              error={errors.note}
            />
          )}
        </fieldset>
        {!done && ready > 0 && (
          <FormActions
            save={{ ...save, isPending: save.isPending || reviewing }}
            label={`نفّذ على ${counted(ready, "shipment")}`}
            {...(!save.isPending && { onCancel: onClose })}
          />
        )}
        {!done && preview.data && ready === 0 && (
          <Button variant="secondary" onClick={onClose}>
            رجوع
          </Button>
        )}
        {done && left && (
          <div className="flex flex-wrap justify-end gap-2">
            {left.length > 0 && (
              <>
                <p className="w-full text-sm text-muted">
                  بقيت الشحنات التي لم تتغير في القائمة. إعادة المحاولة تفحصها وحدها قبل التنفيذ.
                </p>
                <CopyButton
                  text={left.join("\n")}
                  labels={{
                    idle: "انسخ أرقام الباقي",
                    copied: "تم النسخ",
                    failed: "انسخ الأرقام يدوياً",
                  }}
                />
                <Button
                  variant="secondary"
                  onClick={() => {
                    setItems(items.filter(({ number }) => left.includes(number)));
                    setAccepted([]);
                    save.reset();
                  }}
                >
                  أعد المحاولة على الباقي: {formatNumber(left.length)}
                </Button>
              </>
            )}
            <Button onClick={onClose}>تم</Button>
          </div>
        )}
      </form>
    </Dialog>
  );
}

const leftAfter = ({ items }: BulkResult): string[] => {
  const { changes } = groupsOf(items);
  return items.map(({ number }) => number).filter((number) => !changes.includes(number));
};

function LoadAfter({ courier }: { courier: BulkResult["courier"] }) {
  if (!courier) return null;
  const { courierName, before, after, load } = courier;
  return (
    <>
      تدخل قائمة {courierName}، وتخرج معه بعد مسحها في المخزن.
      <b className="block">
        كان عليه {formatNumber(before)}، ويصير {formatNumber(after)} من حمولة {formatNumber(load)}
      </b>
    </>
  );
}
