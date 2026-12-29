import {
  AUDIT_ACTIONS,
  type AuditEntry,
  auditChanges,
  changeInWords,
  isShipmentNumber,
} from "@dahab/shared";
import Link from "next/link";
import { textLink } from "@/components/ui";
import { formatDateTime } from "@/lib/format";

/** من فعل، وماذا، وعلى من. وتحته كل ما تغيّر: من ماذا إلى ماذا */
export function AuditRow({ entry }: { entry: AuditEntry }) {
  const changes = auditChanges(entry);
  const { entityLabel, branchName, coverRole, ip } = entry;
  return (
    <li className="grid gap-x-6 gap-y-1 px-5 py-4 text-sm sm:grid-cols-[1fr_auto]">
      <div className="min-w-0">
        <p>
          <span className="font-semibold">{entry.actorName ?? "النظام"}</span>{" "}
          {AUDIT_ACTIONS[entry.action]}
          {!entry.onSelf && entityLabel && (
            <>
              :{" "}
              {isShipmentNumber(entityLabel) ? (
                <Link href={`/shipments/${entityLabel}`} className={textLink}>
                  {entityLabel}
                </Link>
              ) : (
                <span className="font-semibold">{entityLabel}</span>
              )}
            </>
          )}
        </p>
        {changes.length > 0 && (
          <dl className="mt-1.5 grid gap-y-0.5 text-xs">
            {changes.map((change) => (
              <div key={change.field} className="flex flex-wrap gap-x-1.5">
                <dt className="text-muted">{change.label}:</dt>
                <dd className="min-w-0 break-words">
                  <bdi>{changeInWords(change)}</bdi>
                </dd>
              </div>
            ))}
          </dl>
        )}
      </div>
      <p className="text-xs text-muted sm:text-end">
        <time dateTime={entry.at}>{formatDateTime(entry.at)}</time>
        <span className="block">
          {branchName}
          {branchName && ip && "، "}
          {ip && <bdi dir="ltr">{ip}</bdi>}
        </span>
        {coverRole && <span className="block">كان يغطي بدور {coverRole}</span>}
      </p>
    </li>
  );
}
