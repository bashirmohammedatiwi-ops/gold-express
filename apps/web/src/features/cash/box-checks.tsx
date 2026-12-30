"use client";

import type { BoxCheck } from "@dahab/shared";
import { useState } from "react";
import { NoteDialog } from "@/components/note-dialog";
import { Button, Dot, Row, Rows } from "@/components/ui";
import { formatMoment, formatNumber } from "@/lib/format";
import { useMe } from "@/lib/queries";

/** ما جُرد، الأحدث أولاً. الملغى يبقى مكتوباً ومعه من ألغاه ولماذا */
export function BoxChecks({ checks }: { checks: BoxCheck[] }) {
  const me = useMe();
  const [undoing, setUndoing] = useState<BoxCheck>();
  return (
    <>
      <Rows>
        {checks.map((check) => (
          <Row
            key={check.id}
            mark={<Dot tone={check.undone ? "none" : check.difference === 0 ? "good" : "bad"} />}
            title={formatMoment(check.checkedAt)}
            detail={
              <>
                {check.ownerName}
                {me.scope !== "branch" && `، ${check.branchName ?? "الإدارة العامة"}`}
                {check.note && `. ${check.note}`}
                {check.undone && (
                  <span className="block font-semibold text-ink">
                    ألغاه {check.undone.byName}، {formatMoment(check.undone.at)}
                    {check.undone.note && `: ${check.undone.note}`}
                  </span>
                )}
              </>
            }
            asideBelow={check.undo === "reason"}
            aside={
              <span className="flex items-center justify-between gap-3">
                {check.undo === "reason" && (
                  <Button variant="quiet" onClick={() => setUndoing(check)}>
                    ألغِ الجرد
                  </Button>
                )}
                <Counted check={check} />
              </span>
            }
          />
        ))}
      </Rows>
      {undoing && checks.some((c) => c.id === undoing.id && c.undo === "reason") && (
        <NoteDialog
          expectedUserId={me.id}
          path={`/box-checks/${undoing.id}/undo`}
          title={`إلغاء جرد ${undoing.ownerName}`}
          description="يرجع الصندوق كما كان قبل الجرد بقيد معاكس، ثم يجرده صاحبه من جديد. الجرد الملغى يبقى مكتوباً هنا."
          label="ما الخطأ فيه؟"
          action="ألغِ الجرد"
          onClose={() => setUndoing(undefined)}
        />
      )}
    </>
  );
}

const Counted = ({ check: { counted, difference, undone } }: { check: BoxCheck }) => (
  <span className="text-end tabular-nums">
    <b className={undone ? "block text-muted line-through" : "block"}>{formatNumber(counted)}</b>
    <span className="text-xs text-muted">
      {undone
        ? "ملغى"
        : difference === 0
          ? "مطابق"
          : `${difference < 0 ? "ناقص" : "زائد"} ${formatNumber(Math.abs(difference))}`}
    </span>
  </span>
);
