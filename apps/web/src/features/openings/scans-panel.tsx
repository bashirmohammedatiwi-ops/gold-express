"use client";

import { can, counted, isTooManyMissing, type Opening } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { NoteDialog } from "@/components/note-dialog";
import { Button, Lines, Notice, Panel, PanelTitle, SelectField } from "@/components/ui";
import { queryString } from "@/lib/api";
import { formObject } from "@/lib/form";
import { formatNumber } from "@/lib/format";
import { openingPeopleQuery, type RowsShown } from "@/lib/opening-queries";
import { useMe } from "@/lib/queries";
import { RowsDialog } from "./rows-dialog";

/** كل قطعة في الفرع ومع مندوبيه تُمسح أمام الملف. ما غاب عن المسح لا يدخل بصمت */
export function ScansPanel({ opening }: { opening: Opening }) {
  const me = useMe();
  const { id, scans, files, missingDecision } = opening;
  const [shown, setShown] = useState<RowsShown>();
  const [accepting, setAccepting] = useState(false);
  const readsFile =
    files.some(({ kind }) => kind === "shipments") &&
    (me.scope === "company" || can(me, "openings.prepare"));
  const isTooMany = isTooManyMissing(scans.missing, scans.inFile) && scans.scanned > 0;
  return (
    <Panel id="scans">
      <PanelTitle>مسح القطع</PanelTitle>
      <div className="grid gap-4 px-5 pb-5">
        <Lines
          items={[
            ["في الملف", formatNumber(scans.inFile)],
            ["مُسحت", formatNumber(scans.scanned)],
            ["لم تُمسح بعد", formatNumber(scans.missing)],
            ["في رف المعزول", formatNumber(scans.isolated)],
          ]}
        />
        {missingDecision && (
          <Notice tone="warn">قررت الإدارة أن يكمل النقل مع الغائب: {missingDecision}</Notice>
        )}
        {isTooMany && !missingDecision && (
          <Notice tone="warn">
            الغائب كثير، فلا يُوافق على النقل قبل أن تُوجد القطع أو تقرر الإدارة كتابةً.
          </Notice>
        )}
        <div className="flex flex-wrap gap-2.5">
          {readsFile && scans.missing > 0 && (
            <Button variant="secondary" onClick={() => setShown("missing")}>
              ما لم يُمسح
            </Button>
          )}
          {readsFile && (
            <Button variant="secondary" onClick={() => setShown("repriced")}>
              ما تغيّر سعره
            </Button>
          )}
          {isTooMany && !missingDecision && can(me, "openings.approve") && (
            <Button variant="secondary" onClick={() => setAccepting(true)}>
              يكمل النقل مع الغائب
            </Button>
          )}
        </div>
        {me.branchId !== null && can(me, "shipments.store") && <StartScan id={id} />}
      </div>
      {shown && (
        <RowsDialog id={id} kind="shipments" only={shown} onClose={() => setShown(undefined)} />
      )}
      {accepting && (
        <NoteDialog
          path={`/openings/${id}/missing`}
          field="reason"
          title="يكمل النقل مع الغائب"
          description={`لم تُمسح ${counted(scans.missing, "shipment")}. تُفتح لكل واحدة قضية فقدان عند الموافقة.`}
          label="لماذا نكمل؟"
          action="يكمل"
          onClose={() => setAccepting(false)}
        />
      )}
    </Panel>
  );
}

/** ما في المخزن يُمسح وحده، وما بقي مع كل مندوب يُمسح باسمه */
function StartScan({ id }: { id: number }) {
  const router = useRouter();
  const people = useQuery(openingPeopleQuery(id)).data ?? [];
  return (
    <form
      onSubmit={(event) => {
        const { courierId } = formObject(event);
        router.push(`/openings/scan${queryString({ courierId })}`);
      }}
      className="flex flex-wrap items-end gap-2.5 *:first:min-w-56 *:first:flex-1"
    >
      <SelectField label="أين القطع؟" name="courierId" defaultValue="">
        <option value="">في المخزن</option>
        {people
          .filter(({ isCourier }) => isCourier)
          .map(({ id: courierId, name }) => (
            <option key={courierId} value={courierId}>
              بقيت مع {name}
            </option>
          ))}
      </SelectField>
      <Button type="submit">ابدأ المسح</Button>
    </form>
  );
}
