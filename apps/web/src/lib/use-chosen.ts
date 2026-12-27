import { useState } from "react";

/**
 * المفتوح بجانب القائمة: ما في الرابط، وإلا أول القائمة.
 * الأول يبقى مفتوحاً ولو أخرجه العمل عليه من القائمة، فيُرى جوابه. قائمة أخرى تبدأ من أولها.
 */
export function useChosen(asked: string, list: string, first: number | undefined) {
  const [kept, setKept] = useState<{ list: string; id: number }>();
  if (first !== undefined && kept?.list !== list) setKept({ list, id: first });
  if (asked) return Number(asked);
  return kept?.list === list ? kept.id : first;
}
