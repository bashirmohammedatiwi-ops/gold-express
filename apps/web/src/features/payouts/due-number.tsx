import type { Due } from "@dahab/shared";
import Link from "next/link";
import { textLink } from "@/components/ui";

/** رقم الشحنة يفتحها. وما خرجت من فرع آخر يظهر رقمها وحده، لأن هذا الفرع لا يفتحها */
export function DueNumber({ due: { number, recipientName } }: { due: Due }) {
  const text = <bdi dir="ltr">{number}</bdi>;
  if (recipientName === null) return text;
  return (
    <Link href={`/shipments/${number}`} className={textLink}>
      {text}
    </Link>
  );
}
