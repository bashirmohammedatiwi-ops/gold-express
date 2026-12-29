"use client";

import { COVER_STATES, type Cover } from "@dahab/shared";
import Link from "next/link";
import { useState } from "react";
import { NoteDialog } from "@/components/note-dialog";
import { Badge, Button, Table, type Tone, textLink } from "@/components/ui";
import { formatMoment, namedDay } from "@/lib/format";

const TONES: Record<Cover["state"], Tone> = { live: "good", coming: "warn", past: "neutral" };

/** في صفحة الموظف لا يُعاد اسمه في كل سطر */
export function CoverTable({ covers, isOwn = false }: { covers: Cover[]; isOwn?: boolean }) {
  const [ending, setEnding] = useState<Cover>();
  return (
    <>
      <Table head={[...(isOwn ? [] : ["الموظف"]), "يغطي", "الأيام", "السبب", "الحالة", ""]}>
        {covers.map((cover) => (
          <tr key={cover.id}>
            {!isOwn && (
              <td>
                <Link href={`/users/${cover.userId}`} className={textLink}>
                  {cover.userName}
                </Link>
                <span className="block text-xs text-muted">
                  {cover.homeRole}، {cover.homePlace}
                </span>
              </td>
            )}
            <td>
              <span className="block font-semibold">{cover.branchName}</span>
              <span className="text-xs text-muted">{cover.roleLabel}</span>
            </td>
            <td className="whitespace-nowrap">
              {cover.startsOn === cover.endsOn
                ? namedDay(cover.startsOn)
                : `${namedDay(cover.startsOn)} حتى ${namedDay(cover.endsOn)}`}
            </td>
            <td>
              {cover.reason}
              <span className="block text-xs text-muted">أعطاها {cover.givenByName}</span>
            </td>
            <td>
              <Badge tone={TONES[cover.state]}>{COVER_STATES[cover.state]}</Badge>
              {cover.endedAt && (
                <span className="mt-1 block text-xs text-muted">
                  أنهاها {cover.endedByName}، {formatMoment(cover.endedAt)}: {cover.endReason}
                </span>
              )}
              {cover.state === "past" && cover.leavesCash && (
                <Link href="/branch-days" className={`mt-1 block text-xs ${textLink}`}>
                  بقي نقد في صندوقه هناك
                </Link>
              )}
            </td>
            <td className="text-end">
              {cover.canEnd && (
                <Button variant="quiet" onClick={() => setEnding(cover)}>
                  أنهِها الآن
                </Button>
              )}
            </td>
          </tr>
        ))}
      </Table>
      {ending && (
        <NoteDialog
          path={`/covers/${ending.id}/end`}
          field="reason"
          title={`هل تنهي تغطية ${ending.branchName}؟`}
          description={
            ending.leavesCash
              ? `${ending.userName} عنده نقد في صندوقه هناك. الأفضل أن يسلّمه لزميل أولاً، وإلا يجرده مدير الفرع مع شاهد.`
              : `يرجع ${ending.userName} إلى عمله الأصلي وحده مع أول ضغطة، ولو كان يعمل هناك الآن.`
          }
          label="لماذا قبل موعدها؟"
          action="أنهِ التغطية"
          onClose={() => setEnding(undefined)}
        />
      )}
    </>
  );
}
