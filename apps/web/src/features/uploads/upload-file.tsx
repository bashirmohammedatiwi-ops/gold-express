"use client";

import { canQuickEnter, counted, type StaffUpload } from "@dahab/shared";
import { useIsMutating } from "@tanstack/react-query";
import { useState } from "react";
import { Button, Dialog, FormError, Notice, Panel, PanelTitle, WorkPanel } from "@/components/ui";
import { api, RequestError } from "@/lib/api";
import { formatMoney, formatNumber } from "@/lib/format";
import { useMe, useSave } from "@/lib/queries";
import { ColumnsForm } from "./columns-form";
import { UploadLines } from "./upload-lines";
import { useCreate } from "./use-create";

type FileProps = { upload: StaffUpload; onBlocked: () => void };

/** ملف بعد قراءته: أعمدته إذا لم نعرفها، ثم الجاهز بزر واحد، ثم أسطره لتُصحح */
export function UploadFile({ upload, onBlocked }: FileProps) {
  const creating = useIsMutating({ mutationKey: ["upload-create", upload.id] }) > 0;
  if (upload.missing.length > 0) {
    return (
      <Panel waiting>
        <PanelTitle>اختر أعمدة هذا الملف</PanelTitle>
        <div className="px-5 pb-5">
          <p className="mb-4 text-muted">لم نعرف كل أعمدته من أسمائها. اختر اللازم مرة واحدة.</p>
          <ColumnsForm upload={upload} />
        </div>
      </Panel>
    );
  }
  return (
    <>
      <CreatePanel onBlocked={onBlocked} upload={upload} />
      <fieldset disabled={creating} className="contents">
        <UploadLines upload={upload} />
      </fieldset>
    </>
  );
}

function CreatePanel({ upload, onBlocked }: FileProps) {
  const permitted = canQuickEnter(useMe());
  const { create, progress } = useCreate(upload.id, onBlocked);
  const { ready, doubtful, created, withoutArea, rows, readyAmount, refused } = upload;
  const [review, setReview] = useState<StaffUpload>();
  const busy = useIsMutating() > 0;
  const changed = review !== upload;
  const originError =
    create.error instanceof RequestError &&
    (create.error.code === "origin_changed" ||
      !!(create.error.fields.store || create.error.fields.merchantId));
  if (create.isPending)
    return (
      <Panel>
        <div className="grid gap-3 p-5" role="status" aria-atomic="true">
          <b>{progress ? "تقدّم إنشاء الشحنات" : "جارٍ إنشاء الشحنات وتحديث الملف…"}</b>
          {progress && (
            <>
              <div className="flex flex-wrap justify-between gap-2 tabular-nums">
                <span>
                  أُنشئت من الملف: <b>{formatNumber(progress.created)}</b>
                </span>
                <span>
                  باقية جاهزة: <b>{formatNumber(progress.left)}</b>
                </span>
              </div>
              <progress
                className="h-2 w-full accent-brand"
                aria-label="الشحنات المنشأة من كامل الملف"
                value={progress.created}
                max={rows}
              />
            </>
          )}
        </div>
      </Panel>
    );
  if (!permitted && ready + doubtful > 0)
    return (
      <Notice tone="warn">
        يمكنك مراجعة الأسطر وتصحيحها. تحتاج صلاحية قراءة الشحنات أو تخزينها أو حملها مع الكتابة
        لإنشاء الشحنات.
      </Notice>
    );
  if (!ready && !doubtful && !create.error) {
    if (!refused)
      return (
        <Notice tone="good">اكتمل الملف. أُنشئت {counted(created, "shipment", "object")}.</Notice>
      );
    return (
      <Notice tone="neutral">
        أُنشئت {formatNumber(created)} من {formatNumber(rows)}. صحّح الأسطر المرفوضة هنا، ثم أنشئ ما
        أصبح جاهزاً دون تكرار الشحنات السابقة.
      </Notice>
    );
  }
  return (
    <WorkPanel
      readFirst
      actions={
        permitted && !originError && (ready > 0 || doubtful > 0) ? (
          <>
            {ready > 0 && (
              <Button
                variant="gold"
                size="main"
                disabled={busy}
                onClick={() => create.mutate(false)}
              >
                {`أنشئ ${counted(ready, "shipment", "object")}`}
              </Button>
            )}
            {doubtful > 0 && (
              <Button
                variant="secondary"
                size="main"
                disabled={busy}
                aria-haspopup="dialog"
                onClick={() => setReview(upload)}
              >
                {ready > 0 ? "أنشئها مع المتشابهة" : `أنشئ المتشابهة: ${formatNumber(doubtful)}`}
              </Button>
            )}
          </>
        ) : null
      }
    >
      <dl className="grid grid-cols-2 items-start gap-3 sm:grid-cols-3">
        <div>
          <dt className="text-sm text-muted">جاهزة للإنشاء</dt>
          <dd className="figure text-2xl sm:text-3xl">{formatNumber(ready)}</dd>
        </div>
        <div className="max-sm:col-span-2 max-sm:row-start-2">
          <dt className="text-sm text-muted">مبلغ الجاهزة فقط</dt>
          <dd className="figure text-2xl wrap-anywhere sm:text-3xl">{formatMoney(readyAmount)}</dd>
        </div>
        <div>
          <dt className="text-sm text-muted">أُنشئت من الملف</dt>
          <dd className="figure text-2xl sm:text-3xl">
            {formatNumber(created)}{" "}
            <span className="text-sm text-muted">من {formatNumber(rows)}</span>
          </dd>
        </div>
      </dl>
      <p className="text-sm">
        يشمل الإنشاء كل الأسطر الجاهزة في الملف، حتى ما لا يظهر في التصفية.{" "}
        {created > 0 && "لن تتكرر الشحنات المنشأة."}
      </p>
      {create.error && (
        <Notice tone="bad">
          <p>{create.error.message}</p>
          {originError
            ? "راجع المنشأ قبل رفع الأسطر المتبقية وحدها."
            : "راجع حالة الأسطر ثم أكمل من هذا الملف دون رفعه مجدداً."}
        </Notice>
      )}
      {!originError && <Thousands upload={upload} />}
      {doubtful > 0 && (
        <Notice tone="warn">
          {formatNumber(doubtful)} تشبه شحنات أُنشئت أو أسطراً قبلها. راجع «تشبه غيرها» قبل ضمّها.
          مبالغها خارج مبلغ الجاهزة.
        </Notice>
      )}
      {withoutArea > 0 && (
        <Notice tone="neutral">
          من الجاهزة، {formatNumber(withoutArea)} بلا منطقة معروفة. صحّحها الآن أو دع فرع الوجهة
          يحددها بعد الإنشاء.
        </Notice>
      )}
      {review && (
        <Dialog title="تأكيد إنشاء المتشابهة" onClose={() => setReview(undefined)}>
          <div className="grid gap-4">
            {changed ? (
              <Notice tone="warn">تغيّرت بيانات الملف. ارجع وراجع الأسطر قبل التأكيد.</Notice>
            ) : (
              <>
                <p className="font-semibold wrap-anywhere">
                  <bdi>{upload.merchantName}</bdi> · <bdi>{upload.name}</bdi>
                </p>
                <Notice tone="warn">
                  قد يتكرر طلب الزبون. تأكد أن الأسطر المتشابهة تخص طلبات مستقلة.
                </Notice>
                <p>
                  سيتناول الإنشاء كامل الملف، مهما كانت التصفية. الجاهزة: {formatNumber(ready)}،
                  والمتشابهة: {formatNumber(doubtful)}. المرفوضة والمنشأة سابقاً مستبعدة.
                </p>
                <p className="font-bold">المطلوب إنشاؤه: {formatNumber(ready + doubtful)}</p>
              </>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="secondary" onClick={() => setReview(undefined)}>
                رجوع
              </Button>
              {!changed && (
                <Button
                  disabled={busy}
                  onClick={() => {
                    if (busy || changed) return;
                    setReview(undefined);
                    create.mutate(true);
                  }}
                >
                  أؤكد الإنشاء
                </Button>
              )}
            </div>
          </div>
        </Dialog>
      )}
    </WorkPanel>
  );
}

/** كتب 45 وقصد 45,000: يُسأل مرة، ولا نخمن */
function Thousands({ upload }: { upload: StaffUpload }) {
  const save = useSave(() =>
    api(`/shipment-uploads/${upload.id}/columns`, {
      method: "PUT",
      body: { columns: upload.columns, inThousands: true },
    }),
  );
  if (!upload.asksThousands || upload.inThousands || upload.created > 0) return null;
  return (
    <Notice tone="warn">
      <div className="flex flex-wrap items-center justify-between gap-3">
        كل المبالغ في الملف أقل من 1,000. هل كُتبت بالألف؟
        <Button variant="secondary" busy={save.isPending} onClick={() => save.mutate(undefined)}>
          نعم، 45 تعني 45,000
        </Button>
      </div>
      <FormError error={save.error} />
    </Notice>
  );
}

/** بعد أن عرفنا الأعمدة: لمن رأى أن عموداً وُضع في غير مكانه */
export function ColumnsButton({ upload }: { upload: StaffUpload }) {
  const [open, setOpen] = useState(false);
  const creating = useIsMutating({ mutationKey: ["upload-create", upload.id] }) > 0;
  if (upload.missing.length > 0 || upload.created > 0) return null;
  return (
    <>
      <Button disabled={creating} variant="secondary" onClick={() => setOpen(true)}>
        أعمدة الملف
      </Button>
      {open && (
        <Dialog title="أعمدة الملف" onClose={() => setOpen(false)} wide>
          <ColumnsForm upload={upload} onSaved={() => setOpen(false)} />
        </Dialog>
      )}
    </>
  );
}
