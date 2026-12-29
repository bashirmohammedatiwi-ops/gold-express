import { BRANCH_NEED_CODES, BRANCH_NEEDS, type BranchNeed } from "@dahab/shared";
import { Check } from "lucide-react";
import type { ReactNode } from "react";
import { Row, Rows } from "@/components/ui";

const Mark = ({ isDone }: { isDone: boolean }) => (
  <span
    className={
      isDone
        ? "grid size-6 shrink-0 place-items-center rounded-full bg-good-wash text-good"
        : "size-6 shrink-0 rounded-full border-2 border-step-line"
    }
  >
    {isDone && <Check aria-hidden className="size-4" />}
    <span className="sr-only">{isDone ? "اكتمل:" : "ناقص:"}</span>
  </span>
);

/** ما يحتاجه الفرع قبل أن يبدأ: ما اكتمل بعلامته، وما نقص وأين يُضاف */
export const NeedList = ({
  isDone,
  detailOf,
  fixOf,
}: {
  isDone: (need: BranchNeed) => boolean;
  /** ما يُقال عن الناقص بدل سببه */
  detailOf?: (need: BranchNeed) => ReactNode;
  fixOf?: (need: BranchNeed) => ReactNode;
}) => (
  <Rows>
    {BRANCH_NEED_CODES.map((need) => {
      const { label, why } = BRANCH_NEEDS[need];
      const done = isDone(need);
      return (
        <Row
          key={need}
          mark={<Mark isDone={done} />}
          title={label}
          detail={done ? undefined : (detailOf?.(need) ?? why)}
          aside={done ? undefined : fixOf?.(need)}
        />
      );
    })}
  </Rows>
);
