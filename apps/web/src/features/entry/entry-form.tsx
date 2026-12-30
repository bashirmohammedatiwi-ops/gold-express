"use client";

import {
  ASSIGN_QUESTIONS,
  type AssignQuestion,
  can,
  type ReceiptLookup,
  type Shipment,
} from "@dahab/shared";
import { type UseMutationResult, useQuery } from "@tanstack/react-query";
import { ExternalLink, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { type KeyboardEvent, type RefObject, useEffect, useState } from "react";
import {
  Button,
  FormError,
  Notice,
  Panel,
  PanelTitle,
  TextArea,
  TextField,
  textLink,
} from "@/components/ui";
import { ACCEPT_LABELS } from "@/features/bulk/bulk-answer";
import { type GoodsPhoto, GoodsPhotos } from "@/features/shipments/goods-photos";
import { MoreParcelsPanels } from "@/features/shipments/more-parcels";
import { ParcelFields } from "@/features/shipments/parcel-fields";
import { RecipientFields } from "@/features/shipments/recipient-fields";
import { parcelOf, recipientOf } from "@/features/shipments/shipment-input";
import type { MoreParcel, MoreParcels } from "@/features/shipments/use-more-parcels";
import { api, queryString, RequestError } from "@/lib/api";
import { formObject, numberOrNull } from "@/lib/form";
import { useMe } from "@/lib/queries";
import { originChanged, uncertainEntry } from "./entry-recovery";
import { moveOnEnter } from "./next-field";
import type { Pins } from "./use-pins";

/** حقول الوصل كما كُتبت. تعود كلها إذا تراجع عنه */
export type Written = Record<string, string>;
export interface EntryAttempt {
  written: Written;
  body: object;
  parcels: readonly MoreParcel[];
}
export type Save = UseMutationResult<Shipment, Error, EntryAttempt>;

const questionOf = (error: unknown): AssignQuestion | undefined =>
  error instanceof RequestError && error.code in ASSIGN_QUESTIONS
    ? (error.code as AssignQuestion)
    : undefined;

/** الرجوع يمرّ بالحقول الأساسية حتى الممتلئة، ولا يرسل الوصل من أول حقل. */
function stepThrough(event: KeyboardEvent<HTMLFormElement>) {
  if (
    event.key !== "Enter" ||
    event.defaultPrevented ||
    event.nativeEvent.isComposing ||
    event.altKey ||
    event.metaKey ||
    event.ctrlKey
  )
    return;
  if (!event.shiftKey) return moveOnEnter(event);
  const target = event.target;
  if (
    !(target instanceof HTMLInputElement || target instanceof HTMLSelectElement) ||
    target.matches("[type=checkbox],[type=radio],[type=file]")
  )
    return;
  event.preventDefault();
  const fields = Array.from(
    event.currentTarget.querySelectorAll<HTMLInputElement | HTMLSelectElement>("input,select"),
  );
  const index = fields.indexOf(target);
  for (let i = index - 1; i >= 0; i--) {
    const field = fields[i];
    if (
      !field ||
      field.matches(":disabled,[type=hidden],[type=checkbox],[type=radio],[type=file]") ||
      !field.getClientRects().length
    )
      continue;
    if (field.required || field.name === "reference" || field.name === "areaId") {
      field.focus();
      return;
    }
  }
}

/** وصل واحد. يبدأ مما ثُبّت، أو مما كُتب في وصل تراجع عنه */
export function EntryForm({
  scope,
  expectedUserId,
  requestId,
  written,
  photos,
  onPhotos,
  more,
  pins,
  form,
  save,
  errors,
}: {
  scope: string;
  expectedUserId: string;
  requestId: string;
  written: Written;
  photos: readonly GoodsPhoto[];
  onPhotos: (photos: GoodsPhoto[]) => void;
  /** طرود أخرى على الوصل نفسه */
  more: MoreParcels;
  pins: Pins;
  form: RefObject<HTMLFormElement | null>;
  save: Save;
  errors: Record<string, string>;
}) {
  const { merchant, sender } = pins;
  const asked = pins.asked;
  const question = questionOf(save.error);
  const [changed, setChanged] = useState(false);
  const [missed, setMissed] = useState(false);
  // لا تُبدّل إعادة قراءة التاجر اختيار الموظف عند مراجعة فرع المنشأ.
  const [opening, setOpening] = useState<{ merchantId: string; allowed: boolean }>();
  if (opening && opening.merchantId !== pins.merchantId) setOpening(undefined);
  const review = originChanged(save.error);
  const isReady = sender !== undefined && pins.branchId !== undefined && !pins.blocked;
  const canSave = isReady && !review;
  const originName = pins.store ? pins.store.branchName : merchant?.branchName;
  // الوصل أول ما يُمسح، حالما يُعرف لمن هو. ومن سبق وبدأ يكتب في حقل يبقى فيه، وإلا دخل الهاتف في رقم الوصل
  useEffect(() => {
    if (!canSave || save.isPending || save.error || form.current?.contains(document.activeElement))
      return;
    form.current?.querySelector<HTMLInputElement>("[name=reference]")?.focus();
  }, [form, canSave, save.isPending, save.error]);
  useEffect(() => {
    if (save.error) form.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus();
  }, [form, save.error]);

  const bodyOf = (fields: Written) => ({
    requestId,
    expectedUserId,
    expectedOriginBranchId: pins.branchId,
    merchantId: sender?.merchantId,
    storeId: sender?.storeId ?? null,
    reference: fields.reference,
    ...recipientOf(fields),
    ...parcelOf(fields),
    photoIds: photos.map(({ id }) => id),
    moreParcels: more.body,
    internalNote: fields.internalNote,
    isHere: pins.isHere,
    courierId: pins.courierId || null,
    accepted: pins.accepted,
  });
  /** الوصل نفسه، ومعه ما وافق عليه */
  const agree = (one: AssignQuestion) => {
    const attempt = save.variables;
    if (!canSave || !attempt || !form.current || save.isPending) return;
    // قد يتبدل المندوب أو التاجر أو محتوى الوصل بعد أن ظهر السؤال.
    const current = Object.fromEntries(
      [...new FormData(form.current)].map(([key, value]) => [key, String(value)]),
    );
    if (JSON.stringify(bodyOf(current)) !== JSON.stringify(attempt.body)) {
      save.reset();
      setChanged(true);
      return;
    }
    const accepted = pins.accept(one);
    save.mutate({ ...attempt, body: { ...attempt.body, accepted } });
  };

  return (
    <form
      ref={form}
      onKeyDown={stepThrough}
      onChange={(event) => {
        const field = event.target;
        if (field instanceof HTMLSelectElement && field.name === "allowOpen")
          setOpening({ merchantId: pins.merchantId, allowed: field.value === "true" });
      }}
      onSubmit={(event) => {
        const fields = formObject(event);
        if (save.isPending || uncertainEntry(save.error) || review) return;
        // لا نُرسل تلقائياً بعد التحقق، فقد يطلب فرع المنشأ حقولاً أخرى.
        if (!canSave) {
          setMissed(true);
          return;
        }
        setMissed(false);
        setChanged(false);
        save.mutate(
          structuredClone({ written: fields, body: bodyOf(fields), parcels: more.parcels }),
        );
      }}
      className="flex flex-col gap-4"
    >
      <Panel>
        <PanelTitle
          aside={
            <p className="hidden text-sm text-muted sm:block">
              <kbd dir="ltr" className="font-bold">
                Enter
              </kbd>{" "}
              للتقدّم ·{" "}
              <kbd dir="ltr" className="font-bold">
                Shift + Enter
              </kbd>{" "}
              للرجوع إلى الحقل الأساسي السابق
            </p>
          }
        >
          الوصل والزبون
        </PanelTitle>
        <div className="grid items-start gap-x-4 gap-y-3 px-4 pt-1 pb-4 sm:grid-cols-2 sm:px-5 xl:grid-cols-4 xl:[&>:last-child]:col-span-2">
          <Receipt
            scope={scope}
            value={written.reference}
            sender={pins.blocked ? undefined : sender}
            error={errors.reference}
          />
          <RecipientFields
            values={{
              phone: written.recipientPhone,
              phone2: written.recipientPhone2,
              recipientName: written.recipientName,
              governorate: (written.governorate || pins.governorate) as Shipment["governorate"],
              areaId: numberOrNull(written.areaId),
              address: written.address,
            }}
            errors={errors}
            customerOf={sender?.merchantId}
            pendingMerchantId={
              pins.loading && pins.merchantId ? Number(pins.merchantId) : undefined
            }
            sender={sender}
          />
        </div>
      </Panel>
      <Panel>
        <PanelTitle>الطرد والتحصيل</PanelTitle>
        {missed && (
          <p
            role="alert"
            className="mx-4 mb-2 rounded-control bg-sand p-3 text-sm font-semibold sm:mx-5"
          >
            لم يُحفظ الوصل.{" "}
            {canSave
              ? "اكتمل التحقق. راجع الوصل واضغط Enter مجدداً للحفظ."
              : (pins.problem ??
                (pins.loading
                  ? "جارٍ التحقق من بيانات التاجر واختيارات الوصل. انتظر اكتمال التحقق."
                  : "اختر التاجر قبل الحفظ."))}
          </p>
        )}
        <div className="grid items-start gap-x-4 gap-y-3 px-4 pt-1 pb-4 sm:grid-cols-2 sm:px-5 xl:grid-cols-4 xl:[&>:has(input[name=description])]:col-span-2 xl:[&>:has(textarea)]:col-span-2">
          <ParcelFields
            values={{
              codAmount: numberOrNull(written.codAmount),
              declaredValue: numberOrNull(written.declaredValue),
              pieces: numberOrNull(written.pieces),
              description: written.description,
              notes: written.notes,
              ...(written.allowOpen && { allowOpen: written.allowOpen === "true" }),
              ...(opening && { allowOpen: opening.allowed }),
            }}
            errors={errors}
            asked={asked}
            allowOpen={merchant?.allowOpen ?? false}
          />
          <TextArea
            label="ملاحظة داخلية (اختياري)"
            name="internalNote"
            defaultValue={written.internalNote}
            hint="لموظفي المكتب وحدهم: لا تُطبع، ولا يراها التاجر ولا المندوب"
            error={errors.internalNote}
          />
          {asked && (asked.photo !== "off" || photos.length > 0) && merchant && (
            <GoodsPhotos
              merchantId={merchant.id}
              photos={photos}
              asked={asked}
              error={errors.photoIds}
              onChange={onPhotos}
            />
          )}
        </div>
      </Panel>
      <MoreParcelsPanels more={more} asked={asked} errors={errors} />
      {changed && <Notice tone="warn">تغيّرت البيانات. راجعها ثم احفظ الوصل من جديد.</Notice>}
      {question ? (
        <Notice tone="warn">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <b>{ASSIGN_QUESTIONS[question]}</b>
            <Button
              autoFocus
              disabled={!canSave}
              busy={save.isPending}
              onClick={() => agree(question)}
            >
              {ACCEPT_LABELS[question]}
            </Button>
          </div>
        </Notice>
      ) : (
        !review && !uncertainEntry(save.error) && <FormError error={save.error} />
      )}
      {review && (
        <Notice tone="warn">
          <div role="alert" className="grid gap-1">
            <b>تغيّر منشأ الوصل</b>
            <span>
              لم يُحفظ الوصل. ألغينا تثبيت التخزين والإسناد. راجع التاجر والمتجر والفرع وشروط البضاعة
              قبل الحفظ.
            </span>
            {!isReady && (
              <span>
                {pins.loading ? "جارٍ تحديث بيانات المنشأ…" : "راجع اختيارات المنشأ في أعلى الصفحة."}
              </span>
            )}
          </div>
        </Notice>
      )}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1 basis-56">
          {isReady && merchant && (
            <div className="font-semibold wrap-anywhere">
              <p>
                فرع المنشأ: <bdi>{originName || pins.branchId}</bdi>
              </p>
              <p>
                للتاجر <bdi>{merchant.name}</bdi>
                {pins.store && (
                  <>
                    {" "}
                    · المتجر <bdi>{pins.store.name}</bdi>
                  </>
                )}
                {pins.isHere && " · دخول المخزن"}
              </p>
            </div>
          )}
          {!review && (
            <p className="text-sm text-muted">Enter ينقلك إلى الحقل التالي، وعند آخرها يحفظ.</p>
          )}
        </div>
        {review && isReady && (
          <Button
            variant="secondary"
            className="max-sm:w-full"
            onClick={() => {
              if (isReady && review && !save.isPending) save.reset();
            }}
          >
            اعتمد المنشأ الجديد
          </Button>
        )}
        <Button type="submit" className="max-sm:w-full" busy={save.isPending} disabled={!canSave}>
          احفظ وابدأ التالي
        </Button>
      </div>
    </form>
  );
}

/** الوصل المكتوب من قبل يُعرف حالاً، لا بعد أن تُملأ بقية الحقول */
function Receipt({
  scope,
  value,
  sender,
  error,
}: {
  scope: string;
  value: string | undefined;
  sender: Pins["sender"];
  error: string | undefined;
}) {
  const me = useMe();
  // Enter من القارئ ينقل المؤشر، فلا نبحث مع كل حرف. أول تعديل يلغي النتيجة فوراً.
  const [reference, setReference] = useState(value?.trim() ?? "");
  return (
    <TextField
      label="رقم الوصل"
      name="reference"
      autoComplete="off"
      spellCheck={false}
      enterKeyHint="next"
      dir="ltr"
      defaultValue={value}
      placeholder="امسحه أو اكتبه"
      onChange={() => setReference("")}
      onBlur={(event) => setReference(event.target.value.trim())}
      error={error}
      hint={
        sender && reference && reference.length <= 60 && can(me, "shipments.read") ? (
          <ReceiptCheck scope={scope} reference={reference} sender={sender} />
        ) : undefined
      }
    />
  );
}

/** نطاق التكرار هو التاجر والمتجر معاً. يظل الحفظ هو التحقق النهائي. */
function ReceiptCheck({
  scope,
  reference,
  sender,
}: {
  scope: string;
  reference: string;
  sender: NonNullable<Pins["sender"]>;
}) {
  const { merchantId, storeId } = sender;
  const query = useQuery({
    queryKey: ["receipt", scope, merchantId, storeId, reference],
    queryFn: ({ signal }) =>
      api<ReceiptLookup>(
        `/shipments/entries/receipt${queryString({ merchantId, reference, storeId })}`,
        { signal },
      ).then((data) => {
        if (data.number !== null && (typeof data.number !== "string" || !data.number.trim()))
          throw new Error("استجابة فحص الوصل غير صالحة");
        return data;
      }),
    placeholderData: undefined,
    staleTime: 0,
    refetchOnMount: "always",
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  });
  if (query.isPaused || (query.isError && !query.isFetching)) {
    return (
      <span role="status">
        تعذّر التحقق من تكرار الوصل. يمكنك متابعة الإدخال.{" "}
        <button
          type="button"
          className={textLink}
          disabled={query.isPaused}
          onClick={() => void query.refetch()}
        >
          أعد فحص الوصل
        </button>
      </span>
    );
  }
  if (!query.data || query.isFetching || query.isPlaceholderData || !query.isFetchedAfterMount)
    return <span role="status">جارٍ التحقق من رقم الوصل…</span>;
  if (query.data.number === null) return <span role="status">لم نجد وصلاً مطابقاً.</span>;
  const { number } = query.data;
  return (
    <span className="flex flex-wrap items-center justify-between gap-x-2 rounded-control bg-bad-wash px-2.5 py-1 text-sm">
      <span
        role="status"
        aria-atomic="true"
        className="flex min-w-0 flex-wrap items-center gap-x-1.5 font-semibold text-bad"
      >
        <TriangleAlert aria-hidden className="size-4 shrink-0" />
        <span>مسجل من قبل في</span>
        <Link
          href={`/shipments/${encodeURIComponent(number)}`}
          target="_blank"
          rel="noreferrer"
          prefetch={false}
          className={`${textLink} inline-flex min-h-10 min-w-0 items-center gap-1`}
        >
          <bdi dir="ltr" className="tabular-nums wrap-anywhere">
            {number}
          </bdi>
          <ExternalLink aria-hidden className="size-3.5 shrink-0" />
          <span className="sr-only">في نافذة جديدة</span>
        </Link>
      </span>
      <button
        type="button"
        className={`${textLink} min-h-10`}
        onClick={(event) => {
          const input = event.currentTarget.form?.elements.namedItem("reference");
          if (input instanceof HTMLInputElement) {
            input.focus();
            input.select();
          }
        }}
      >
        صحّح رقم الوصل
      </button>
    </span>
  );
}
