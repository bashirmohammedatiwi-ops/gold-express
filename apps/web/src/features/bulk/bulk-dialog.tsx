"use client";

import {
  type AssignQuestion,
  BULK_ACTIONS,
  BULK_OUTCOMES,
  type BulkAction,
  type BulkResult,
  can,
  counted,
  isoDayOf,
  onlyReads,
} from "@dahab/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import {
  Button,
  CopyButton,
  Dialog,
  FormActions,
  FormError,
  fieldErrors,
  TextArea,
} from "@/components/ui";
import { api, isOffline, RequestError } from "@/lib/api";
import { formatNumber } from "@/lib/format";
import { meQuery, useMe } from "@/lib/queries";
import { forgetSaved } from "@/lib/unsaved";
import { BulkAnswer } from "./bulk-answer";
import { groupsOf } from "./bulk-groups";
import { CourierChoice, useCourierOptions } from "./courier-choice";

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
  disabled = false,
  currentNumbers,
  expectedUserId,
  onBlocked,
  onAttempt,
  onResolved,
  onDone,
  onClose,
}: {
  action: BulkAction;
  numbers: readonly string[];
  /** اختير قبل فتحها، في شاشة المسح */
  courierId?: string;
  /** اليوم الذي نوزع له. بدونه اليوم */
  day?: string;
  disabled?: boolean;
  expectedUserId?: string;
  onBlocked?: () => void;
  onAttempt?: (items: { number: string; requestId: string }[]) => void;
  onResolved?: (items: { number: string; requestId: string }[]) => boolean;
  currentNumbers?: readonly string[];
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
  const me = useMe();
  const cover = useQuery(meQuery).data?.cover?.id;
  const current = JSON.stringify([
    me.id,
    cover,
    me.scope,
    me.regionId,
    me.branchId,
    me.role,
    me.permissions,
    action,
    day,
    chosenBefore,
  ]);
  const [scope] = useState(current);
  const [denied, setDenied] = useState(false);
  const allowed =
    !denied && current === scope && !onlyReads(me) && can(me, BULK_ACTIONS[action].permission);
  const [targetDay] = useState(() => day ?? isoDayOf(new Date()));
  const [uncertain, setUncertain] = useState(false);
  const sending = useRef(false);
  // المعاينة تشمل التحديد كله. نحتفظ بأرقام العمليات نفسها عند إرسال الجاهز فقط.
  const body = {
    action,
    items,
    accepted,
    expectedUserId: expectedUserId ?? me.id,
    ...(courierId && { courierId, day: targetDay }),
  };
  const checked = (result: BulkResult, selection: typeof items) => {
    if (
      !Array.isArray(result?.items) ||
      result.items.length !== selection.length ||
      result.items.some(
        (item, i) => item?.number !== selection[i]?.number || !BULK_OUTCOMES.includes(item.outcome),
      ) ||
      (result.courier?.courierId ?? "") !== courierId
    )
      throw new Error("لم تتطابق النتيجة مع الاختيار");
    return result;
  };
  type Submission = { payload: typeof body & { note: string }; reviewed: BulkResult["items"] };
  const request = async (path: string, input: typeof body, signal?: AbortSignal) => {
    try {
      return checked(
        await api<BulkResult>(path, { method: "POST", body: input, signal }),
        input.items,
      );
    } catch (error) {
      if (
        !signal?.aborted &&
        error instanceof RequestError &&
        ([401, 403].includes(error.status) || error.code === "work_changed")
      ) {
        setDenied(true);
        onBlocked?.();
      }
      throw error;
    }
  };
  const client = useQueryClient();
  const save = useMutation({
    retry: false,
    mutationFn: async ({ payload: input, reviewed }: Submission) => {
      onAttempt?.(input.items);
      const result = await request("/shipments/bulk", input);
      // لا نزيل نجاحاً متأخراً من قائمة أخرى فتحت بعد مغادرة شاشة المسح.
      if (!onResolved || onResolved(input.items)) {
        onDone(
          result.items.filter(({ outcome }) => outcome === "changes").map(({ number }) => number),
        );
      }
      const received = new Map(result.items.map((item) => [item.number, item]));
      return {
        result: { ...result, items: reviewed.map((item) => received.get(item.number) ?? item) },
        skipped: reviewed.filter((item) => !received.has(item.number)).map((item) => item.number),
      };
    },
    onSuccess: async () => {
      forgetSaved();
      if (!chosenBefore) return client.invalidateQueries();
      // تتغيّر حمولة المندوب، أما القوائم غير المعروضة فتُقرأ عند الرجوع إليها.
      await client.invalidateQueries({
        refetchType: "none",
        predicate: ({ queryKey }) => queryKey[0] !== "me",
      });
      await client.refetchQueries({ type: "active", queryKey: ["dispatch-available"] });
    },
  });
  const done = save.data?.result;
  // التحديث الخلفي قد يخرج شحنة من نتائج البحث أثناء فتح المعاينة.
  // احتفظ بنتيجة ما نُفّذ وبهوية الطلب الذي ضاع ردّه إلى أن تُحسم النتيجة.
  const stale =
    !disabled &&
    !done &&
    !save.isPending &&
    !uncertain &&
    currentNumbers !== undefined &&
    (items.length !== currentNumbers.length ||
      items.some(({ number }) => !currentNumbers.includes(number)));
  const editing = !stale && allowed && !save.isPending && !done && !uncertain && !disabled;
  const choose = action === "assign" && !chosenBefore;
  const options = useCourierOptions(editing && choose, scope);
  const mayPreview = editing && (!choose || options.valid(courierId));
  const preview = useQuery({
    queryKey: ["bulk-preview", scope, body],
    queryFn: async ({ signal }) => request("/shipments/bulk/preview", body, signal),
    enabled: mayPreview,
    retry: false,
    gcTime: 0,
  });
  const result =
    done ??
    (mayPreview && preview.isSuccess && preview.fetchStatus === "idle" ? preview.data : undefined);
  const ready = result?.items.filter(({ outcome }) => outcome === "changes").length ?? 0;
  const send = (input: Submission) => {
    if (stale || sending.current || save.isPending || done || !allowed || disabled) return;
    sending.current = true;
    save.mutate(input, {
      onError: (error) => {
        sending.current = false;
        if (
          !(error instanceof RequestError) ||
          isOffline(error) ||
          error.status >= 500 ||
          error.status === 408 ||
          error.status === 429
        )
          setUncertain(true);
        else if (!uncertain) onResolved?.(input.payload.items);
      },
    });
  };
  if (stale)
    return (
      <Dialog title="تغيّر التحديد" onClose={onClose}>
        <p role="alert">تغيّرت الشحنات المعروضة. راجع التحديد قبل فتح معاينة جديدة.</p>
        <Button onClick={onClose}>رجوع إلى القائمة</Button>
      </Dialog>
    );
  if (!allowed)
    return (
      <Dialog title="تغيّر نطاق العمل" onClose={onClose}>
        <Button onClick={onClose}>إغلاق</Button>
      </Dialog>
    );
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
          if (!mayPreview || !ready || (action !== "assign" && !note.trim())) return;
          if (!result) return;
          const selected = items.filter((_, index) => result.items[index]?.outcome === "changes");
          send({
            payload: { ...body, items: selected, note: note.trim() },
            reviewed: result.items,
          });
        }}
      >
        <fieldset className="grid min-w-0 gap-4" disabled={!editing && !done}>
          {action === "assign" && !chosenBefore && !done && (
            <CourierChoice
              value={courierId}
              options={options}
              onChange={(id) => {
                setAccepted([]);
                setCourierId(id);
                save.reset();
              }}
            />
          )}
          {mayPreview && preview.isError && (
            <>
              <p role="alert">
                {Object.values(fieldErrors(preview.error))[0] ?? preview.error.message}
              </p>
              <Button variant="secondary" onClick={() => void preview.refetch()}>
                إعادة المعاينة
              </Button>
            </>
          )}
          {mayPreview && preview.fetchStatus !== "idle" && (
            <p className="text-muted">نفحص كل شحنة…</p>
          )}
          {result && (
            <BulkAnswer
              result={result}
              isDone={done !== undefined}
              skipped={save.data?.skipped}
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
              maxLength={400}
              required
              value={note}
              onChange={(event) => setNote(event.target.value)}
              hint="يبقى في سجل كل شحنة باسمك"
              error={errors.note}
            />
          )}
        </fieldset>
        {!done && disabled && <p role="status">انتظر تحديث القائمة قبل المتابعة</p>}
        {save.isPending && <p role="status">جارٍ التنفيذ…</p>}
        {!done && uncertain && (
          <>
            <p role="alert">
              لم نتأكد من نتيجة التنفيذ. قد تكون بعض الشحنات تغيّرت.{" "}
              {onAttempt
                ? "تحقّق مما أُسند دون إعادة التنفيذ."
                : "أعد إرسال نفس الطلب هنا قبل إغلاق النافذة."}
            </p>
            <FormError error={save.error} />
            {onAttempt ? (
              <Button onClick={onClose}>افتح شاشة الاستعادة</Button>
            ) : (
              <Button
                disabled={disabled || save.isPending}
                onClick={() => {
                  if (save.variables) send(save.variables);
                }}
              >
                إعادة إرسال نفس الطلب
              </Button>
            )}
          </>
        )}
        {mayPreview && ready > 0 && (
          <>
            <p className="text-sm text-muted">
              يعيد النظام فحص الشحنات الجاهزة عند التنفيذ، وقد تتغيّر أهليتها.
            </p>
            {errors.courierId && <p role="alert">{errors.courierId}</p>}
            <FormActions
              save={save}
              disabled={action !== "assign" && !note.trim()}
              label={`نفّذ على الجاهز فقط (${formatNumber(ready)})`}
              onCancel={onClose}
            />
          </>
        )}
        {!done && result && ready === 0 && (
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
                    sending.current = false;
                    setUncertain(false);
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
