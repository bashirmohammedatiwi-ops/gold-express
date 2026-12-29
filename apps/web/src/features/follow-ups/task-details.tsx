import {
  CALL_PARTIES,
  CALL_RESULTS,
  CALLERS,
  type FollowUpTask,
  STATUS_LABELS,
} from "@dahab/shared";
import Link from "next/link";
import { Lines, textLink } from "@/components/ui";
import { formatDate, formatMoment, formatNumber } from "@/lib/format";

/** ما يُسأل عنه أثناء المكالمة: الشحنة، ومن اتصل قبلنا وماذا سمع */
export const TaskDetails = ({ task }: { task: FollowUpTask }) => (
  <>
    <Lines
      items={[
        [
          "الشحنة",
          <Link key="number" href={`/shipments/${task.number}`} className={textLink}>
            <bdi dir="ltr">{task.number}</bdi>
          </Link>,
        ],
        ["حالها", STATUS_LABELS[task.status]],
        ["التاجر", task.merchantName],
        ["العنوان", [task.areaName, task.address].filter(Boolean).join("، ")],
        ["المبلغ (د.ع)", formatNumber(task.codAmount)],
      ]}
    />
    {task.calls.length > 0 && (
      <ul aria-label="الاتصالات السابقة" className="divide-y divide-line">
        {task.calls.map((call) => (
          <li key={call.at} className="flex flex-wrap justify-between gap-x-4 py-2.5">
            <span>
              {call.isMerchants ? CALLERS.merchant[call.party] : CALL_PARTIES[call.party]}:{" "}
              {CALL_RESULTS[call.result].label}
              {call.date && ` ${formatDate(call.date)}`}
              {call.note && `، ${call.note}`}
            </span>
            <span className="text-sm text-muted">
              {call.actorName}، {formatMoment(call.at)}
            </span>
          </li>
        ))}
      </ul>
    )}
  </>
);
