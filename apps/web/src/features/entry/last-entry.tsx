"use client";

import type { EntriesToday } from "@dahab/shared";
import Link from "next/link";
import { useState } from "react";
import { Button, FormError, textLink } from "@/components/ui";
import { LabelsLink } from "@/features/shipments/labels-link";
import { api } from "@/lib/api";
import { useSave } from "@/lib/queries";

/** آخر ما حُفظ والتراجع عنه. قبل النموذج، فيصله Shift+Tab من حقل الوصل */
export function LastEntry({
  canRead,
  last,
  expectedUserId,
  onFailure,
  onUndone,
}: {
  expectedUserId: string;
  onFailure: (error: unknown) => void;
  canRead: boolean;
  last: EntriesToday["last"] | undefined;
  onUndone: (number: string) => void;
}) {
  const [undone, setUndone] = useState<string>();
  return (
    // قبل أول وصل لا سطر هنا: العدد فوقه صفر، وحقل الوصل يقول «امسحه»
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5 has-[>p:empty:only-child]:hidden">
      <p aria-live="polite" className="flex-1 basis-64">
        {undone && (
          <span className="block text-muted">
            تراجعت عن <bdi dir="ltr">{undone}</bdi>، ورقم وصلها صالح من جديد.
          </span>
        )}
        {last && (
          <>
            آخر ما أدخلته{" "}
            {canRead ? (
              <Link prefetch={false} href={`/shipments/${last.number}`} className={textLink}>
                <bdi dir="ltr">{last.number}</bdi>
              </Link>
            ) : (
              <bdi dir="ltr">{last.number}</bdi>
            )}
            {last.reference && (
              <>
                ، وصل <bdi dir="ltr">{last.reference}</bdi>
              </>
            )}
            {last.numbers.length > 1 && `، وعدد طرودها ${last.numbers.length}`}
          </>
        )}
      </p>
      {last && (
        <Undo
          canRead={canRead}
          expectedUserId={expectedUserId}
          onFailure={onFailure}
          key={last.number}
          number={last.number}
          numbers={last.numbers}
          onDone={() => {
            setUndone(last.number);
            onUndone(last.number);
          }}
        />
      )}
    </div>
  );
}

function Undo({
  canRead,
  number,
  expectedUserId,
  onFailure,
  numbers,
  onDone,
}: {
  expectedUserId: string;
  onFailure: (error: unknown) => void;
  canRead: boolean;
  number: string;
  /** أكثر من واحد لوصل بعدة طرود، ويتراجع عنها كلها */
  numbers: readonly string[];
  onDone: () => void;
}) {
  // انقطاع الإنترنت بعد الضغط لا يجعل الثانية تراجعاً آخر
  const [requestId] = useState(() => crypto.randomUUID());
  const undo = useSave(async (body: object) => {
    await api(`/shipments/${number}/undo-entry`, { method: "POST", body });
    // هذا الزر يذهب مع شحنته حالما يتحدث ما حوله، فلا ينتظره
    onDone();
  });
  return (
    <>
      {canRead && (
        <LabelsLink numbers={numbers} variant="secondary">
          {numbers.length > 1 ? "اطبع ملصقات طرودها" : "اطبع ملصقها"}
        </LabelsLink>
      )}
      <Button
        variant="secondary"
        busy={undo.isPending}
        onClick={() => undo.mutate({ requestId, expectedUserId }, { onError: onFailure })}
      >
        تراجع عنها
      </Button>
      {undo.error && (
        <div className="basis-full">
          <FormError error={undo.error} />
        </div>
      )}
    </>
  );
}
