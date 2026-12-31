import { can, type ReceiptLookup } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { ExternalLink, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { TextField, textLink } from "@/components/ui";
import { api, queryString } from "@/lib/api";
import { useMe } from "@/lib/queries";
import type { Pins } from "./use-pins";

/** الوصل المكتوب من قبل يُعرف حالاً، لا بعد أن تُملأ بقية الحقول */
export function ReceiptField({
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
