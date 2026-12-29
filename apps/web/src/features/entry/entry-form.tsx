"use client";

import {
  ASSIGN_QUESTIONS,
  type AssignQuestion,
  type Shipment,
  type ShipmentList,
} from "@dahab/shared";
import { type UseMutationResult, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { type RefObject, useEffect, useState } from "react";
import { Button, FormError, Notice, Panel, TextArea, TextField, textLink } from "@/components/ui";
import { ACCEPT_LABELS } from "@/features/bulk/bulk-answer";
import { type GoodsPhoto, GoodsPhotos } from "@/features/shipments/goods-photos";
import { MoreParcelsPanels } from "@/features/shipments/more-parcels";
import { ParcelFields } from "@/features/shipments/parcel-fields";
import { RecipientFields } from "@/features/shipments/recipient-fields";
import { parcelOf, recipientOf } from "@/features/shipments/shipment-input";
import type { MoreParcel, MoreParcels } from "@/features/shipments/use-more-parcels";
import { api, queryString, RequestError } from "@/lib/api";
import { formObject, numberOrNull } from "@/lib/form";
import { goodsAskedQuery } from "@/lib/queries";
import { uncertainEntry } from "./entry-recovery";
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
  const asked = useQuery({
    ...goodsAskedQuery(sender?.merchantId ?? 0, sender?.storeId ?? null),
    enabled: sender !== undefined,
  }).data;
  const question = questionOf(save.error);
  const [changed, setChanged] = useState(false);
  const isReady = sender !== undefined;
  // الوصل أول ما يُمسح، حالما يُعرف لمن هو. ومن سبق وبدأ يكتب في حقل يبقى فيه، وإلا دخل الهاتف في رقم الوصل
  useEffect(() => {
    if (!isReady || save.isPending || save.error || form.current?.contains(document.activeElement))
      return;
    form.current?.querySelector<HTMLInputElement>("[name=reference]")?.focus();
  }, [form, isReady, save.isPending, save.error]);
  useEffect(() => {
    if (save.error) form.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus();
  }, [form, save.error]);

  const bodyOf = (fields: Written) => ({
    requestId,
    expectedUserId,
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
    if (!attempt || !form.current || save.isPending) return;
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
      onKeyDown={moveOnEnter}
      onSubmit={(event) => {
        const fields = formObject(event);
        if (!isReady || save.isPending || uncertainEntry(save.error)) return;
        setChanged(false);
        save.mutate(
          structuredClone({ written: fields, body: bodyOf(fields), parcels: more.parcels }),
        );
      }}
      className="flex flex-col gap-4"
    >
      <Panel>
        <div className="grid grid-flow-dense items-start gap-4 p-5 sm:grid-cols-2 xl:grid-cols-4 xl:[&>:has(textarea)]:col-span-2">
          <Receipt
            scope={scope}
            value={written.reference}
            sender={sender}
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
            customerOf={merchant?.id}
            sender={sender}
          />
          <ParcelFields
            values={{
              codAmount: numberOrNull(written.codAmount),
              declaredValue: numberOrNull(written.declaredValue),
              pieces: numberOrNull(written.pieces),
              description: written.description,
              notes: written.notes,
              ...(written.allowOpen && { allowOpen: written.allowOpen === "true" }),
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
          {asked && asked.photo !== "off" && merchant && (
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
            <Button autoFocus busy={save.isPending} onClick={() => agree(question)}>
              {ACCEPT_LABELS[question]}
            </Button>
          </div>
        </Notice>
      ) : (
        !uncertainEntry(save.error) && <FormError error={save.error} />
      )}
      <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-2">
        <p className="text-muted">Enter ينقلك إلى الحقل التالي، وعند آخرها يحفظ.</p>
        <Button type="submit" busy={save.isPending} disabled={!isReady}>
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
  const [typed, setTyped] = useState("");
  const reference = typed.trim();
  const same = useQuery({
    queryKey: ["receipt", scope, sender, reference],
    queryFn: async () => {
      const filters = { q: reference, merchantId: sender?.merchantId };
      const { items } = await api<ShipmentList>(`/shipments${queryString(filters)}`);
      return items.filter((item) => item.reference === reference);
    },
    enabled: sender !== undefined && reference !== "",
  }).data?.[0];
  return (
    <TextField
      label="رقم الوصل"
      name="reference"
      dir="ltr"
      defaultValue={value}
      placeholder="امسحه أو اكتبه"
      onBlur={(event) => setTyped(event.target.value)}
      error={error}
      hint={
        same ? (
          <span className="text-bad">
            مسجل من قبل في{" "}
            <Link href={`/shipments/${same.number}`} target="_blank" className={textLink}>
              <bdi dir="ltr">{same.number}</bdi>
            </Link>
          </span>
        ) : undefined
      }
    />
  );
}
