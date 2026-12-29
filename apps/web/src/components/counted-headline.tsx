import { type Counted, countedParts } from "@dahab/shared";
import type { ComponentProps } from "react";
import { Headline } from "@/components/ui";

/**
 * الرقم الكبير ومعدوده جملة واحدة: «3 شحنات عندكم الآن»، فلا يُسأل: ثلاثة ماذا؟
 * rest بلا فعل ولا صفة، حتى يصح مع الواحدة والاثنتين والعشر.
 */
export function CountedHeadline({
  count,
  noun,
  rest,
  figures,
}: {
  count: number;
  noun: Counted;
  rest: string;
  figures?: ComponentProps<typeof Headline>["figures"];
}) {
  const [value, counted] = countedParts(count, noun);
  return (
    <Headline
      value={value}
      label={counted ? `${counted} ${rest}` : rest}
      {...(figures ? { figures } : {})}
    />
  );
}
