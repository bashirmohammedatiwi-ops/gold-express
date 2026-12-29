import { type RuleChange, ruleSentence, ruleValue, type WorkRule } from "@dahab/shared";
import { formatDateTime } from "@/lib/format";

/** الرقم في مكانه من الجملة، بلون ما يُضغط لمن يغيّره */
export function Sentence({
  code,
  value,
  isButton = false,
}: {
  code: WorkRule;
  value: number;
  isButton?: boolean;
}) {
  const [before, after] = ruleSentence(code);
  return (
    <>
      {before}
      <b
        className={
          isButton
            ? "rounded-control bg-brand-tint px-2 py-0.5 whitespace-nowrap text-link group-hover:underline"
            : "whitespace-nowrap"
        }
      >
        <bdi>{ruleValue(code, value)}</bdi>
      </b>
      {after}
    </>
  );
}

/** من غيّره ومتى، وكم كان قبله */
export function changeLine({ by, at, before, forCompany }: RuleChange): string {
  const where = forCompany ? "للشركة كلها" : "لهذا الفرع";
  const was = before ?? (forCompany ? "الرقم الأصلي" : "رقم الشركة");
  return `آخر تغيير ${where}: ${by ?? "النظام"}، ${formatDateTime(at)}. كان ${was}`;
}
