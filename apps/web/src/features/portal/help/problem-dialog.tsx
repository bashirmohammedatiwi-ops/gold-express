"use client";

import {
  inOrderWords,
  mayReport,
  OWN_PROBLEM_KINDS,
  type OwnProblemKind,
  type OwnProblemSent,
  ownProblemOf,
} from "@dahab/shared";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { RadioCards } from "@/components/radio-cards";
import { Dialog, FormActions, fieldErrors, Notice, TextArea } from "@/components/ui";
import { formObject } from "@/lib/form";
import { useSave } from "@/lib/queries";
import { send } from "../api";
import { PhotoPicker, usePickedPhotos } from "../photos/photo-picker";
import { useMember } from "../queries";

/** ما يسبق الاختيار حتى لا يُفاجأ به بعده */
function aboutOf(kind: OwnProblemKind): string | undefined {
  const photos = ownProblemOf(kind).photos?.atLeast;
  if (photos) return photos === 1 ? "تحتاج صورة" : "تحتاج صورتين";
  return kind === "person" ? "لا يراها هو" : undefined;
}

/**
 * يخبرنا بما حدث، ثم يُفتح طلبه في «المساعدة» ليتابع جوابنا.
 * about ما يتكلم عنه، ومنه ما يُعرض عليه من المشكلات.
 */
export function ProblemDialog({
  title,
  kinds = OWN_PROBLEM_KINDS,
  number = null,
  payoutId = null,
  onClose,
}: {
  title: string;
  kinds?: readonly OwnProblemKind[];
  number?: string | null;
  payoutId?: number | null;
  onClose: () => void;
}) {
  const me = useMember();
  const router = useRouter();
  const allowed = kinds.filter((kind) => mayReport(me, kind));
  const [chosen, setKind] = useState<OwnProblemKind>();
  const kind = allowed.length === 1 ? allowed[0] : chosen;
  const [requestId] = useState(() => crypto.randomUUID());
  const picked = usePickedPhotos();
  const save = useSave((text: string | undefined) =>
    send<OwnProblemSent>("/tickets", {
      ...{ requestId, number, payoutId, problem: kind, text: text?.trim() || null },
      ...{ isCourier: kind === "person" && number !== null, photoIds: picked.ids },
    }),
  );
  const needs = kind && ownProblemOf(kind);
  const errors = fieldErrors(save.error);
  const missing = (needs?.photos?.atLeast ?? 0) - picked.photos.length;
  return (
    <Dialog title={title} onClose={onClose}>
      <form
        className="grid gap-4"
        onSubmit={(event) =>
          save.mutate(formObject(event).text, {
            onSuccess: ({ ticket }) => router.push(`/help/${ticket.id}`),
          })
        }
      >
        {allowed.length > 1 && (
          <RadioCards
            title="ماذا حدث؟"
            name="problem"
            options={allowed.map((value) => {
              const about = aboutOf(value);
              return {
                value,
                label: inOrderWords(ownProblemOf(value).label),
                ...(about && { about }),
              };
            })}
            chosen={kind}
            onChoose={setKind}
            error={errors.problem}
          />
        )}
        {needs?.photos && <PhotoPicker picked={picked} label={needs.photos.label} />}
        {needs && (
          <TextArea
            label={needs.needsText ? "اكتب ما تريد" : "شرح (اختياري)"}
            name="text"
            rows={3}
            required={needs.needsText}
            error={errors.text}
          />
        )}
        {kind === "person" && number && (
          <Notice tone="neutral">
            نفهمها عن المندوب الذي معه الطلب. إذا كانت عن غيره فاكتب من هو.
          </Notice>
        )}
        {missing > 0 && (
          <p className="text-muted">
            {missing === 1 ? "بقيت صورة واحدة قبل الإرسال." : "بقيت صورتان قبل الإرسال."}
          </p>
        )}
        <FormActions
          save={{ error: save.error, isPending: save.isPending || picked.isSending }}
          label="أرسل"
          onCancel={onClose}
        />
      </form>
    </Dialog>
  );
}
