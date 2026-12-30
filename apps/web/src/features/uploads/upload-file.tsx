"use client";

import { canQuickEnter, counted, maskPhone, type StaffUpload } from "@dahab/shared";
import { useIsFetching, useIsMutating } from "@tanstack/react-query";
import { useContext, useState } from "react";
import { Button, Dialog, FormError, Notice, Panel, PanelTitle, WorkPanel } from "@/components/ui";
import { RequestError } from "@/lib/api";
import { formatMoney, formatNumber } from "@/lib/format";
import { useMe } from "@/lib/queries";
import { useUploadScope } from "@/lib/upload-queries";
import { ColumnsForm } from "./columns-form";
import { UploadLines } from "./upload-lines";
import { useCreate } from "./use-create";
import { UploadEditing, useUploadEdit } from "./use-upload-edit";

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
  const scope = useUploadScope();
  const checking = useIsFetching({ queryKey: ["shipment-upload", upload.id, scope] }) > 0;
  const editing = useContext(UploadEditing)?.editing;
  const busy = useIsMutating() > 0 || checking || editing;
  const changed =
    review?.reviewVersion !== upload.reviewVersion ||
    review?.ready !== ready ||
    review?.doubtful !== doubtful;
  const stale = create.error instanceof RequestError && create.error.code === "review_changed";
  const unavailable =
    !upload.reviewVersion ||
    !upload.doubtfulRows?.length ||
    (stale && create.variables === upload.reviewVersion);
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
                disabled={busy || unavailable}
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
          {stale
            ? "أُلغيت الموافقة السابقة. راجع الأسطر المحدّثة قبل التأكيد مجدداً."
            : originError
              ? "راجع المنشأ قبل رفع الأسطر المتبقية وحدها."
              : "راجع حالة الأسطر ثم أكمل من هذا الملف دون رفعه مجدداً."}
        </Notice>
      )}
      {!originError && <Thousands upload={upload} />}
      {doubtful > 0 && (
        <Notice tone="warn">
          {formatNumber(doubtful)} تشبه شحنات أُنشئت أو أسطراً قبلها. راجع «تشبه غيرها» قبل ضمّها.
          مبالغها خارج مبلغ الجاهزة.
          {unavailable && <b className="block">حدّث الملف لعرض الأسطر قبل الموافقة.</b>}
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
          <div className="grid min-w-0 gap-3">
            {changed || unavailable ? (
              <Notice tone="warn">تغيّرت بيانات الملف. ارجع وراجع الأسطر قبل التأكيد.</Notice>
            ) : (
              <>
                <p className="text-sm font-semibold wrap-anywhere">
                  <bdi>{review.merchantName}</bdi> · <bdi>{review.name}</bdi>
                </p>
                <Notice tone="warn">
                  قد يتكرر طلب الزبون. تأكد أن الأسطر المتشابهة تخص طلبات مستقلة.
                </Notice>
                <ReviewRows upload={review} />
                <div className="rounded-control bg-sand px-3 py-2">
                  <p className="font-bold">المطلوب إنشاؤه: {formatNumber(ready + doubtful)}</p>
                  <p className="text-sm text-muted">
                    كل الجاهزة ({formatNumber(ready)}) وكل المتشابهة ({formatNumber(doubtful)}) في
                    الملف، مهما كانت التصفية.
                  </p>
                </div>
              </>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="secondary" onClick={() => setReview(undefined)}>
                رجوع
              </Button>
              {!changed && !unavailable && (
                <Button
                  disabled={busy}
                  onClick={() => {
                    if (busy || changed || unavailable) return;
                    setReview(undefined);
                    create.mutate(review.reviewVersion);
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

/** لا نعرض الرقم كاملاً، ولا نعيد تفسير المبلغ المكتوب قبل تطبيق خيار الآلاف. */
function ReviewRows({ upload }: { upload: StaffUpload }) {
  const { doubtfulRows: rows, doubtful } = upload;
  return (
    <div className="grid min-w-0 gap-2">
      <p className="text-sm font-semibold">
        الأسطر المتشابهة المعروضة: {formatNumber(rows.length)} من {formatNumber(doubtful)}
      </p>
      {rows.length < doubtful && (
        <p className="text-sm text-muted">
          هذه معاينة جزئية. ارجع إلى «تشبه غيرها» لمراجعة الباقي قبل الموافقة على الجميع.
        </p>
      )}
      <ul
        aria-label="معاينة المتشابهة"
        className="max-h-[32dvh] divide-y divide-line overflow-y-auto rounded-control border border-line text-sm"
      >
        {rows.map((row) => {
          const reference = row.values.find((v) => v.field === "reference")?.text;
          return (
            <li key={row.line} className="grid gap-1 px-3 py-2 wrap-anywhere">
              <div className="flex flex-wrap items-baseline gap-x-2">
                <b className="text-link">السطر {formatNumber(row.line)}</b>
                {reference && (
                  <span>
                    وصل <bdi>{reference}</bdi>
                  </span>
                )}
                {row.phone && (
                  <bdi className="ms-auto tabular-nums text-muted" dir="ltr">
                    {maskPhone(row.phone)}
                  </bdi>
                )}
              </div>
              <p>
                {row.name && (
                  <>
                    <bdi className="font-semibold">{row.name}</bdi> ·{" "}
                  </>
                )}
                {row.text}
              </p>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** كتب 45 وقصد 45,000: يُسأل مرة، ولا نخمن */
function Thousands({ upload }: { upload: StaffUpload }) {
  const save = useUploadEdit(upload.id, false);
  const editing = useContext(UploadEditing)?.editing;
  const pending = useIsMutating() > 0;
  const stale = save.error instanceof RequestError && save.error.code === "review_changed";
  if (!upload.asksThousands || upload.inThousands || upload.created > 0) return null;
  return (
    <Notice tone="warn">
      <div className="flex flex-wrap items-center justify-between gap-3">
        كل المبالغ في الملف أقل من 1,000. هل كُتبت بالألف؟
        <Button
          variant="secondary"
          busy={save.isPending}
          disabled={editing || pending || !upload.reviewVersion || stale}
          onClick={() =>
            save.mutate({
              path: `/shipment-uploads/${upload.id}/columns`,
              method: "PUT",
              body: {
                columns: upload.columns,
                inThousands: true,
                expectedReviewVersion: upload.reviewVersion,
              },
            })
          }
        >
          نعم، 45 تعني 45,000
        </Button>
      </div>
      <FormError error={save.error} />
      {stale && (
        <Button
          variant="secondary"
          disabled={editing || pending}
          busy={save.isPending}
          onClick={async () => {
            if (await save.reload()) save.reset();
          }}
        >
          حدّث بيانات الملف
        </Button>
      )}
    </Notice>
  );
}

/** بعد أن عرفنا الأعمدة: لمن رأى أن عموداً وُضع في غير مكانه */
export function ColumnsButton({ upload }: { upload: StaffUpload }) {
  const [open, setOpen] = useState(false);
  const creating = useIsMutating({ mutationKey: ["upload-create", upload.id] }) > 0;
  const editing = useContext(UploadEditing)?.editing;
  const saving = useIsMutating({ mutationKey: ["upload-edit", upload.id] }) > 0;
  if (upload.missing.length > 0 || upload.created > 0) return null;
  return (
    <>
      <Button
        disabled={creating || editing || saving}
        variant="secondary"
        onClick={() => setOpen(true)}
      >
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
