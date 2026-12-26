"use client";

import {
  can,
  counted,
  OPENING_FILE_KINDS,
  OPENING_FILE_LABELS,
  OPENING_NEEDED_FILES,
  type Opening,
  type OpeningFileKind,
  type OpeningMerchants,
} from "@dahab/shared";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { FilePick } from "@/components/file-pick";
import {
  Button,
  Dot,
  FormError,
  fieldErrors,
  Notice,
  Panel,
  PanelTitle,
  Row,
  Rows,
} from "@/components/ui";
import { api, queryString } from "@/lib/api";
import { downloadFile } from "@/lib/download";
import { formatMoment, formatNumber } from "@/lib/format";
import type { RowsShown } from "@/lib/opening-queries";
import { useMe, useSave } from "@/lib/queries";
import { RowsDialog } from "./rows-dialog";

type OpeningFile = Opening["files"][number];
interface Shown {
  kind: OpeningFileKind;
  only: RowsShown;
}

/** الملفات الخمسة من النظام القديم. يُرفع الملف مرة ثانية كاملاً بعد تصحيحه */
export function FilesPanel({ opening }: { opening: Opening }) {
  const { id, files } = opening;
  const mayUpload = can(useMe(), "openings.prepare");
  const [shown, setShown] = useState<Shown>();
  return (
    <Panel id="files">
      <PanelTitle>الملفات من النظام القديم</PanelTitle>
      <Rows>
        {OPENING_FILE_KINDS.map((kind) => {
          const file = files.find((one) => one.kind === kind);
          return (
            <Row
              key={kind}
              mark={<Dot tone={toneOf(file)} />}
              title={OPENING_FILE_LABELS[kind]}
              detail={
                file
                  ? stateOf(file)
                  : ABSENT[OPENING_NEEDED_FILES.includes(kind) ? "needed" : "optional"]
              }
              aside={
                <span className="flex flex-wrap justify-end gap-2">
                  {file && file.refused > 0 && (
                    <Button variant="danger" onClick={() => setShown({ kind, only: "refused" })}>
                      المرفوض {formatNumber(file.refused)}
                    </Button>
                  )}
                  {mayUpload && <FileActions id={id} kind={kind} isThere={file !== undefined} />}
                </span>
              }
            />
          );
        })}
      </Rows>
      <NewMerchants opening={opening} />
      {mayUpload && isReadyForMerchants(opening) && <ReviewPapers id={id} />}
      {shown && <RowsDialog id={id} {...shown} onClose={() => setShown(undefined)} />}
    </Panel>
  );
}

const ABSENT = { needed: "لم يُرفع", optional: "لا يوجد، والملف اختياري" };

const isReadyForMerchants = ({ status, files }: Opening) =>
  status === "draft" &&
  files.every(({ refused }) => refused === 0) &&
  (["dues", "shipments"] as const).every((kind) => files.some((file) => file.kind === kind));

/** يراجعها التجار قبل الليلة بأسبوع، فيُصحح الخطأ في الملف لا بعد النقل */
function ReviewPapers({ id }: { id: number }) {
  const print = useMutation({ mutationFn: () => downloadFile(`/openings/${id}/papers`) });
  return (
    <div className="grid gap-3 border-t border-line p-5">
      <p>
        أعطِ كل تاجر كشفه ليراجعه قبل النقل بسبعة أيام. ما يجده خطأ تصححه في الملف وترفعه من جديد.
      </p>
      <FormError error={print.error} />
      <Button
        className="justify-self-start"
        variant="secondary"
        busy={print.isPending}
        onClick={() => print.mutate()}
      >
        نزّل كشوف التجار
      </Button>
    </div>
  );
}

const toneOf = (file: OpeningFile | undefined) =>
  file ? (file.refused > 0 ? "bad" : "good") : "none";
const stateOf = ({ rows, name, uploadedByName, uploadedAt }: OpeningFile) =>
  `${counted(rows, "line")} من ${name}. رفعه ${uploadedByName}، ${formatMoment(uploadedAt)}`;

function FileActions({
  id,
  kind,
  isThere,
}: {
  id: number;
  kind: OpeningFileKind;
  isThere: boolean;
}) {
  const upload = useSave((file: File) =>
    api<Opening>(`/openings/${id}/files/${kind}${queryString({ name: file.name })}`, {
      method: "PUT",
      body: file,
    }),
  );
  const template = useMutation({ mutationFn: () => downloadFile(`/openings/templates/${kind}`) });
  const label = OPENING_FILE_LABELS[kind];
  const { file: refused } = fieldErrors(upload.error);
  return (
    <>
      <FormError error={upload.error ?? template.error} />
      {refused && <Notice tone="bad">{refused}</Notice>}
      <Button
        variant="quiet"
        aria-label={`قالب ${label}`}
        busy={template.isPending}
        onClick={() => template.mutate()}
      >
        القالب
      </Button>
      <FilePick
        label={isThere ? "ارفعه من جديد" : "ارفع الملف"}
        name={`ملف ${label}`}
        accept=".xlsx,.csv"
        busy={upload.isPending}
        onPick={(file) => upload.mutate(file)}
      />
    </>
  );
}

/** تجار الملف الذين لا حساب لهم. تُنشأ مئات في الضغطة، ويكمل بأخرى */
function NewMerchants({ opening: { id, newMerchants } }: { opening: Opening }) {
  const mayCreate = can(useMe(), "merchants.write");
  const create = useSave(() =>
    api<OpeningMerchants>(`/openings/${id}/merchants`, { method: "POST" }),
  );
  const { data: done } = create;
  if (newMerchants === 0 && !done) return null;
  return (
    <div className="grid gap-3 border-t border-line p-5">
      {newMerchants > 0 && (
        <p>
          {counted(newMerchants, "merchant")} في الملف بلا حساب عندنا.
          {!mayCreate && " ينشئها مدير الفرع."}
        </p>
      )}
      {done && done.created > 0 && (
        <Notice tone="good">الحسابات التي أُنشئت: {formatNumber(done.created)}.</Notice>
      )}
      {done && done.refused.length > 0 && (
        <Notice tone="bad">
          {done.refused.map(({ line, message }) => (
            <span key={line} className="block">
              السطر {line}: {message}
            </span>
          ))}
        </Notice>
      )}
      <FormError error={create.error} />
      {mayCreate && newMerchants > 0 && (
        <Button
          className="justify-self-start"
          busy={create.isPending}
          onClick={() => create.mutate(undefined)}
        >
          {done && done.left > 0 ? `أكمل الباقي ${formatNumber(done.left)}` : "أنشئ حساباتهم"}
        </Button>
      )}
    </div>
  );
}
