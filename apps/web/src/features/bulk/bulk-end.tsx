"use client";

import type { BulkAction, BulkResult } from "@dahab/shared";
import { Button, CopyButton } from "@/components/ui";
import { formatNumber } from "@/lib/format";
import { groupsOf } from "./bulk-groups";

const EFFECTS: Record<Exclude<BulkAction, "assign">, string> = {
  confirm_return: "تصير راجعة إلى تاجرها، ولا تخرج إلى الزبون بعدها",
  resend: "تعود إلى طريق الزبون، وتُوزع من جديد",
  cancel: "تُلغى قبل أن نستلمها، ولا رجوع عن الإلغاء",
};

/** ما سيحدث للجاهز منها إذا نُفّذ */
export function Effect({ action, courier }: Pick<BulkResult, "courier"> & { action: BulkAction }) {
  return action === "assign" ? <LoadAfter courier={courier} /> : EFFECTS[action];
}

function LoadAfter({ courier }: { courier: BulkResult["courier"] }) {
  if (!courier) return null;
  const { courierName, before, after, load } = courier;
  return (
    <>
      تدخل قائمة {courierName}، وتخرج معه بعد مسحها في المخزن.
      <b className="block">
        كان عليه {formatNumber(before)}، ويصير {formatNumber(after)} من حمولة {formatNumber(load)}
      </b>
    </>
  );
}

/** ما لم يتغير منها، فتُعاد المحاولة عليه وحده */
export const leftAfter = ({ items }: BulkResult): string[] => {
  const { changes } = groupsOf(items);
  return items.map(({ number }) => number).filter((number) => !changes.includes(number));
};

export function LeftBehind({
  numbers,
  onRetry,
}: {
  numbers: readonly string[];
  onRetry: () => void;
}) {
  if (numbers.length === 0) return null;
  return (
    <>
      <p className="w-full text-sm text-muted">
        بقيت الشحنات التي لم تتغير في القائمة. إعادة المحاولة تفحصها وحدها قبل التنفيذ.
      </p>
      <CopyButton
        text={numbers.join("\n")}
        labels={{
          idle: "انسخ أرقام الباقي",
          copied: "تم النسخ",
          failed: "انسخ الأرقام يدوياً",
        }}
      />
      <Button variant="secondary" onClick={onRetry}>
        أعد المحاولة على الباقي: {formatNumber(numbers.length)}
      </Button>
    </>
  );
}
