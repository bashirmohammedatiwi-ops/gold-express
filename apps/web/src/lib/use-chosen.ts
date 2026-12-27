import { useState } from "react";

/**
 * المفتوح بجانب القائمة: ما في الرابط، وإلا أول القائمة يوم فُتحت.
 * القوائم تتجدد وحدها، فلا يتبدل المفتوح تحت يد من يعمل عليه ولو صار غيره أولاً.
 * يبقى مفتوحاً ولو أخرجه العمل عليه من القائمة، فيُرى جوابه. isGone لما لا يبقى منه ما يُرى.
 */
export function useChosen<Id extends string | number>({
  asked,
  list,
  first,
  isGone,
}: {
  asked: Id | undefined;
  /** قائمة أخرى تبدأ من أولها */
  list: string;
  first: Id | undefined;
  isGone?: (id: Id) => boolean;
}): Id | undefined {
  const [kept, setKept] = useState<{ list: string; id: Id }>();
  const isKept = kept?.list === list && !isGone?.(kept.id);
  if (first !== undefined && !isKept) setKept({ list, id: first });
  return asked ?? (isKept ? kept.id : first);
}
