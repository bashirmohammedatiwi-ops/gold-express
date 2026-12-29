"use client";

import { can, type Opening } from "@dahab/shared";
import { useState } from "react";
import { Button, Dot, Notice, Panel, PanelTitle, Row, Rows } from "@/components/ui";
import { formatNumber } from "@/lib/format";
import { useMe } from "@/lib/queries";
import { AmountDialog } from "./amount-dialog";
import { BookedDialog } from "./booked-dialog";

type Box = Opening["counts"][number];
type Asked = { is: "count" } | { is: "witness"; box: Box } | { is: "booked"; box: Box | null };

/** نقد الفرع: صاحبه يعدّ، وشاهد يعدّ معه، والإدارة تكتب رقم الدفتر القديم قبل أن ترى العدّ */
export function BoxesPanel({ opening }: { opening: Opening }) {
  const me = useMe();
  const { id, counts } = opening;
  const [asked, setAsked] = useState<Asked>();
  const close = () => setAsked(undefined);
  const isHere = me.branchId === opening.branchId;
  const mayCount = isHere && can(me, "cash.receive");
  const mayWitness = isHere && can(me, "couriers.witness") && !can(me, "cash.receive");
  const mayBook = me.scope === "company" && can(me, "openings.check");
  const mine = counts.find(({ userId }) => userId === me.id);
  return (
    <Panel id="boxes">
      <PanelTitle
        aside={
          <>
            {mayCount && (
              <Button onClick={() => setAsked({ is: "count" })}>
                {mine?.isWritten ? "عدّ من جديد" : "اكتب ما عددته"}
              </Button>
            )}
            {mayBook && (
              <Button variant="secondary" onClick={() => setAsked({ is: "booked", box: null })}>
                رقم من الدفتر القديم
              </Button>
            )}
          </>
        }
      >
        نقد الفرع
      </PanelTitle>
      <Rows>
        {counts.map((box) => (
          <Row
            key={box.userId}
            mark={<Dot tone={box.isCounted && box.isBooked ? "good" : "warn"} />}
            title={box.userName}
            detail={stateOf(box)}
            asideBelow
            aside={
              <span className="flex flex-wrap items-center gap-2.5">
                <Gap box={box} />
                {mayWitness && box.isWritten && box.witnessName === null && (
                  <Button onClick={() => setAsked({ is: "witness", box })}>أشهد</Button>
                )}
                {mayBook && !box.isBooked && (
                  <Button variant="secondary" onClick={() => setAsked({ is: "booked", box })}>
                    رقم الدفتر
                  </Button>
                )}
              </span>
            }
          />
        ))}
      </Rows>
      {counts.length === 0 && (
        <p className="px-5 pb-5 text-muted">لم يُعدّ أي صندوق بعد. كل من عنده نقد للشركة يعدّه.</p>
      )}
      {asked?.is === "count" && (
        <AmountDialog
          path={`/openings/${id}/count`}
          field="counted"
          title="نقد صندوقك"
          description="عدّه أمام الشاهد. يكتب هو أيضاً ما عدّه، ولا يرى رقمك"
          label="ما عددته، د.ع"
          action="احفظ عدّي"
          onClose={close}
        >
          {mine?.witnessName && (
            <Notice tone="warn">عدّ جديد يمحو شهادة {mine.witnessName} وتوقيع المدير.</Notice>
          )}
        </AmountDialog>
      )}
      {asked?.is === "witness" && (
        <AmountDialog
          path={`/openings/${id}/counts/${asked.box.userId}/witness`}
          field="counted"
          title={`صندوق ${asked.box.userName}`}
          description="عدّه بنفسك أمام صاحبه، واكتب ما عددته أنت"
          label="ما عددته، د.ع"
          action="أشهد"
          onClose={close}
        />
      )}
      {asked?.is === "booked" && <BookedDialog opening={opening} box={asked.box} onClose={close} />}
    </Panel>
  );
}

function stateOf({ isCourier, isWritten, witnessName, booked, commission, isBooked }: Box): string {
  const count = isCourier
    ? "مندوب لم ينتهِ يومه قبل النقل"
    : witnessName
      ? `عُدّ، وشهد ${witnessName}`
      : isWritten
        ? "عُدّ، وينتظر شاهداً"
        : "لم يُعدّ بعد";
  const book =
    booked !== null
      ? `في الدفتر القديم ${formatNumber(booked)}`
      : isBooked
        ? "كتبت الإدارة رقم الدفتر"
        : "ينتظر رقم الدفتر القديم من الإدارة";
  const owed = commission > 0 ? `عمولته ${formatNumber(commission)}` : null;
  return [count, book, owed].filter(Boolean).join("، ");
}

/** يظهر حين يُعرف الرقمان. الفرق لا يوقف النقل، وتُفتح له قضية */
function Gap({ box: { counted, booked } }: { box: Box }) {
  if (counted === null) return null;
  const gap = booked === null ? 0 : counted - booked;
  return (
    <span className="text-end">
      <b className="block tabular-nums">{formatNumber(counted)}</b>
      {booked !== null && (
        <span className={gap === 0 ? "text-xs text-good" : "text-xs text-bad"}>
          {gap === 0 ? "مطابق" : `${gap < 0 ? "ناقص" : "زائد"} ${formatNumber(Math.abs(gap))}`}
        </span>
      )}
    </span>
  );
}
