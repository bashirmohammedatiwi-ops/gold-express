"use client";

import {
  BOX_STATE_LABELS,
  type BoxState,
  type BranchDayNow,
  can,
  DESK_STATE_LABELS,
} from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { NoteDialog } from "@/components/note-dialog";
import {
  Button,
  Dot,
  type DotTone,
  FormError,
  ListState,
  Panel,
  Row,
  Rows,
  textLink,
  WorkPanel,
} from "@/components/ui";
import { api, queryString } from "@/lib/api";
import { calendarDay, formatMoment } from "@/lib/format";
import { branchDayQuery } from "@/lib/money-queries";
import { useMe, useSave } from "@/lib/queries";
import { AbsentBoxDialog } from "./absent-box";

const BOX_DOTS: Record<BoxState, DotTone> = {
  waiting: "warn",
  difference: "bad",
  witness: "warn",
  checked: "good",
};
type Box = BranchDayNow["boxes"][number];
type Courier = BranchDayNow["couriers"][number];

/** ما يلزم قبل إنهاء يوم الفرع: نقد كل مندوب، ثم جرد كل صندوق، ثم اعتماد المدير */
export function DayClose({ branchId }: { branchId: number }) {
  const me = useMe();
  const query = useQuery(branchDayQuery(branchId));
  const [absent, setAbsent] = useState<Courier>();
  const [counting, setCounting] = useState<Box>();
  const close = useSave(() =>
    api("/branch-days", { method: "POST", body: { branchId, note: null } }),
  );
  const { data: day } = query;
  if (!day) {
    return (
      <Panel>
        <ListState query={query} empty={false} emptyText="" />
      </Panel>
    );
  }
  if (day.closedAt) {
    return (
      <WorkPanel>
        <b className="text-lg">انتهى يوم {calendarDay(day.day)}</b>
        <p className="text-muted">{formatMoment(day.closedAt)}. ما يتحرك بعده يدخل في الغد.</p>
      </WorkPanel>
    );
  }
  const mayClose = can(me, "cash.approve");
  const isReady =
    day.couriers.every(({ absentCaseId }) => absentCaseId !== null) &&
    day.boxes.every(({ state }) => state === "checked");
  return (
    <WorkPanel
      // زر لا يعمل بعد لا يغطي القائمة على الهاتف
      readFirst={!day.canClose}
      actions={
        mayClose && (
          <Button
            size="main"
            variant="gold"
            disabled={!day.canClose}
            busy={close.isPending}
            onClick={() => close.mutate(undefined)}
          >
            أنهِ يوم {calendarDay(day.day)}
          </Button>
        )
      }
    >
      <b className="text-lg">{isReady ? "كل شيء جاهز لإنهاء اليوم" : "لا ينتهي اليوم قبل هذا"}</b>
      <div className="-mx-5">
        <Rows>
          {day.couriers.map((courier) => (
            <Row
              key={courier.courierId}
              mark={<Dot tone={courier.absentCaseId === null ? "warn" : "bad"} />}
              title={
                courier.absentCaseId === null ? (
                  <Link
                    href={`/cash${queryString({ courierId: courier.courierId, branchId: String(branchId) })}`}
                    className={textLink}
                  >
                    {courier.courierName}
                  </Link>
                ) : (
                  courier.courierName
                )
              }
              detail={
                courier.absentCaseId === null
                  ? `نقد مندوب: ${DESK_STATE_LABELS[courier.state]}`
                  : `انقطع، القضية ${courier.absentCaseId}. لا يوقف إنهاء اليوم`
              }
              aside={
                courier.absentCaseId === null &&
                mayClose && (
                  <Button variant="quiet" onClick={() => setAbsent(courier)}>
                    لم يرجع
                  </Button>
                )
              }
            />
          ))}
          {day.boxes.map((box) => (
            <Row
              key={box.ownerId}
              mark={<Dot tone={BOX_DOTS[box.state]} />}
              title={`صندوق ${box.ownerName}`}
              detail={BOX_STATE_LABELS[box.state]}
              aside={
                box.state !== "checked" &&
                mayClose &&
                box.ownerId !== me.id && (
                  <Button variant="quiet" onClick={() => setCounting(box)}>
                    {box.state === "witness" ? "عدّه مرة ثانية" : "صاحبه غائب"}
                  </Button>
                )
              }
            />
          ))}
        </Rows>
      </div>
      <FormError error={close.error} />
      {counting && (
        <AbsentBoxDialog
          branchId={branchId}
          owner={{ id: counting.ownerId, name: counting.ownerName }}
          onClose={() => setCounting(undefined)}
        />
      )}
      {absent && (
        <NoteDialog
          path={`/couriers/${absent.courierId}/absence`}
          title={`${absent.courierName} لم يرجع`}
          description="تُفتح قضية باسمه، ويبقى نقده بذمته وشحناته بعهدته"
          label="ماذا فعلتم للوصول إليه؟"
          action="سجّل انقطاعه"
          onClose={() => setAbsent(undefined)}
        />
      )}
    </WorkPanel>
  );
}
