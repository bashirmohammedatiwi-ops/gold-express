"use client";

import type { PartnerAsk } from "@dahab/shared";
import { Handshake } from "lucide-react";
import { useState } from "react";
import { Button, Callout, Dialog, FormError, fieldErrors } from "@/components/ui";
import { formObject } from "@/lib/form";
import { formatMoment } from "@/lib/format";
import { useSave } from "@/lib/queries";
import { send } from "../api";
import { OwnerCodeField, useOwnerCode } from "../owner-code";

/** ما يستطيعه الشريك وما لا يستطيعه. يُقرأ قبل الموافقة، وبعدها في صفحته */
export function PartnerCan() {
  return (
    <dl className="grid gap-3 sm:grid-cols-2">
      <div>
        <dt className="font-semibold">يستطيع</dt>
        <dd className="text-muted">
          أن يرسل الطلبات باسمك ويطلب المندوب، ويرى طلباتك وزبائنك وكشوفك، ويفتح القضايا.
        </dd>
      </div>
      <div>
        <dt className="font-semibold">لا يستطيع</dt>
        <dd className="text-muted">أن يطلب مالك، أو يوافق على تخفيض.</dd>
      </div>
    </dl>
  );
}

/** شريك يريد أن يعمل باسم هذا الحساب. الموافقة برمز، فهي تفتح حسابه لغيره */
export function PartnerAskCard({ ask }: { ask: PartnerAsk }) {
  const [isOpen, setOpen] = useState(false);
  return (
    <>
      <Callout
        icon={Handshake}
        title={`${ask.partnerName} يطلب أن يعمل باسمك`}
        detail={`وصل طلبه ${formatMoment(ask.askedAt)}. لا يعمل شيئاً قبل موافقتك.`}
        actions={
          <Button variant="primary" onClick={() => setOpen(true)}>
            راجعه وأجب
          </Button>
        }
      />
      {isOpen && <AnswerDialog ask={ask} onClose={() => setOpen(false)} />}
    </>
  );
}

function AnswerDialog({ ask, onClose }: { ask: PartnerAsk; onClose: () => void }) {
  const code = useOwnerCode();
  const save = useSave((body: { agree: boolean; code?: string | undefined }) =>
    send(`/partner-asks/${ask.id}/answer`, body),
  );
  const isBusy = save.isPending || code.isPending;
  return (
    <Dialog title={`${ask.partnerName} يعمل باسمك؟`} onClose={onClose}>
      <form
        className="grid gap-4"
        onSubmit={(event) => {
          const fields = formObject(event);
          if (!code.data) return code.mutate();
          save.mutate({ agree: true, code: fields.code }, { onSuccess: onClose });
        }}
      >
        <PartnerCan />
        <p>تخرج منه متى شئت.</p>
        {code.data && <OwnerCodeField sent={code.data} error={fieldErrors(save.error).code} />}
        <FormError error={code.error ?? save.error} />
        <div className="flex flex-wrap gap-2">
          <Button type="submit" busy={isBusy}>
            أوافق
          </Button>
          <Button
            variant="secondary"
            disabled={isBusy}
            onClick={() => save.mutate({ agree: false }, { onSuccess: onClose })}
          >
            لا أوافق
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
