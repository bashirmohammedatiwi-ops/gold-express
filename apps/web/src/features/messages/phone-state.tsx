"use client";

import { can, type MessagesState } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { Notice, textLink } from "@/components/ui";
import { formatMoney } from "@/lib/format";
import { useMe } from "@/lib/queries";
import { messagesStateQuery } from "./queries";

export const areMessagesOn = (state: MessagesState | undefined): boolean =>
  Boolean(state?.isOn && state.hasProvider);

/** null إذا لم يُكتب الثمن، فلا نعرض كلفة لا نعرفها */
export const costText = (parts: number, price: number | null): string | null =>
  price === null ? null : `نحو ${formatMoney(parts * price)}`;

/** لا يظهر إلا وهي مطفأة: ماذا ينقصها، ومن أين تُشغَّل */
export function MessagesOffNote() {
  const me = useMe();
  const state = useQuery(messagesStateQuery).data;
  if (!state || areMessagesOn(state)) return null;
  return (
    <Notice tone="neutral">
      رسائل الهاتف مطفأة، فلا تخرج منها واحدة.{" "}
      {state.isOn
        ? "القسم يعمل، ولم تُربط شركة ترسلها بعد."
        : "اضبط نصوصها واحسب كلفتها من الآن، وتخرج يوم تشغّلها."}{" "}
      {can(me, "system.manage") && !state.isOn && (
        <Link href="/settings/modules" className={textLink}>
          افتح «الأقسام الاختيارية»
        </Link>
      )}
    </Notice>
  );
}
