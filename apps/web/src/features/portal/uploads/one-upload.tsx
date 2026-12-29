"use client";

import type { Upload, UploadField, UploadProgress } from "@dahab/shared";
import { counted, inOrderWords, NEEDED_COLUMNS } from "@dahab/shared";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Check, FileDown } from "lucide-react";
import { useState } from "react";
import {
  Button,
  ButtonLink,
  Callout,
  CheckLine,
  FormError,
  ListState,
  More,
  Notice,
  Panel,
  PanelTitle,
  Table,
} from "@/components/ui";
import { formatNumber } from "@/lib/format";
import { useSave } from "@/lib/queries";
import { own, ownFile, send } from "../api";
import { ordersAt } from "../orders/places-bar";
import { useCan } from "../queries";
import { PortalPage } from "../shell/page";
import { type FieldMap, FieldsMap } from "./field-map";
import { UPLOADS, uploadQuery } from "./queries";

/** ملف واحد قبل أن يُضاف منه شيء: كم جاهز، وما الناقص ولماذا، ثم ضغطة تضيف الجاهز */
export function OneUploadPage({ id }: { id: number }) {
  const query = useQuery(uploadQuery(id));
  const upload = query.data;
  return (
    <PortalPage
      narrow
      title={upload?.name ?? "ملف الطلبات"}
      description={upload?.storeName ?? undefined}
      back={{ href: "/uploads", label: "طلبات من Excel" }}
    >
      {upload ? (
        <Reading upload={upload} />
      ) : (
        <Panel>
          <ListState query={query} empty={false} emptyText="" />
        </Panel>
      )}
    </PortalPage>
  );
}

const mapOf = ({ columns }: Upload): FieldMap =>
  Object.fromEntries(columns.map(({ field, column }) => [field, String(column)]));

function Reading({ upload }: { upload: Upload }) {
  const { created, missing, doubtful, refused, inThousands, asksThousands } = upload;
  const [withDoubtful, setWithDoubtful] = useState(false);
  const read = useSave(({ columns, inThousands }: { columns: FieldMap; inThousands: boolean }) =>
    send<Upload>(
      `${UPLOADS}/${upload.id}/columns`,
      {
        columns: Object.entries(columns).map(([field, column]) => ({
          field,
          column: Number(column),
        })),
        inThousands,
      },
      "PUT",
    ),
  );
  const columns = (
    <FieldsMap
      places={upload.headers.map((label, index) => [String(index), label || `عمود ${index + 1}`])}
      chosen={mapOf(upload)}
      needed={NEEDED_COLUMNS satisfies readonly UploadField[]}
      none="ليس في الملف"
      disabled={read.isPending}
      onChange={(columns) => read.mutate({ columns, inThousands })}
    />
  );
  if (missing.length > 0) {
    return (
      <>
        <Notice tone="warn">
          لم نعرف بعض أعمدة ملفك. اختر عمود كل واحد، ثم ترى ما فيه قبل أن تضيفه.
        </Notice>
        <Panel className="grid gap-4 p-5">
          {columns}
          <FormError error={read.error} />
        </Panel>
      </>
    );
  }
  return (
    <>
      <Result upload={upload} withDoubtful={withDoubtful} onCreated={() => setWithDoubtful(false)}>
        {asksThousands && created === 0 && (
          <CheckLine
            checked={inThousands}
            disabled={read.isPending}
            onChange={(on) => read.mutate({ columns: mapOf(upload), inThousands: on })}
          >
            المبالغ مكتوبة بالألف: 45 في ملفك تعني 45,000
          </CheckLine>
        )}
        {doubtful > 0 && (
          <CheckLine checked={withDoubtful} onChange={setWithDoubtful}>
            أضف المكررة أيضاً ({formatNumber(doubtful)})
          </CheckLine>
        )}
        <FormError error={read.error} />
      </Result>
      {refused > 0 && <Refused upload={upload} />}
      {doubtful > 0 && (
        <Panel>
          <PanelTitle>تشبه طلبات أخرى: {formatNumber(doubtful)}</PanelTitle>
          <p className="px-5 pb-3 text-muted">
            هاتفها ومبلغها مثل طلب قريب. لا نضيفها إلا إذا قلت ذلك فوق.
          </p>
          <UploadRows rows={upload.doubtfulRows} all={doubtful} why="ما تشبهه" />
        </Panel>
      )}
      {created === 0 && (
        <Panel className="px-5 py-2">
          <More label="الأعمدة كما قرأناها">
            <div className="pb-3">{columns}</div>
          </More>
        </Panel>
      )}
    </>
  );
}

/** دفعة بعد دفعة، فيرى أين وصل. وإذا انقطع يكمل من حيث وقف، ولا يُضاف طلب مرتين */
function useCreate(id: number) {
  const [progress, setProgress] = useState<UploadProgress>();
  const save = useSave(async (withDoubtful: boolean) => {
    let isFirst = true;
    let at: UploadProgress;
    do {
      // وافق على ما رآه، وما نجده مكرراً أثناء الإضافة لم يره بعد
      at = await own<UploadProgress>(`${UPLOADS}/${id}/create`, {
        method: "POST",
        body: { withDoubtful: withDoubtful && isFirst },
      });
      isFirst = false;
      setProgress(at);
    } while (at.left > 0);
    return at;
  });
  return { save, progress: save.isPending ? progress : undefined };
}

function Result({
  upload: { id, created, ready, doubtful, rows, withoutArea },
  withDoubtful,
  onCreated,
  children,
}: {
  upload: Upload;
  withDoubtful: boolean;
  onCreated: () => void;
  children: React.ReactNode;
}) {
  const handsOver = useCan("shipments.handover");
  const { save, progress } = useCreate(id);
  const count = ready + (withDoubtful ? doubtful : 0);
  return (
    <>
      {created > 0 && (
        <Callout
          icon={Check}
          title={`أُضيف ${counted(created, "request")}، وهي عندك الآن`}
          detail="لم يُرسل شيء بعد. اطبع ملصقاتها، ثم اطلب المندوب."
          actions={
            <ButtonLink
              variant={count > 0 ? "primary" : "gold"}
              href={handsOver ? "/handover" : ordersAt("yours")}
            >
              {handsOver ? "جهّزها للمندوب" : "افتحها"}
            </ButtonLink>
          }
        />
      )}
      {(count > 0 || created === 0) && (
        <Panel waiting={count > 0} className="grid gap-4 p-5">
          <div>
            <h2 className="text-lg">
              جاهز: {formatNumber(ready)} من {formatNumber(rows)}
            </h2>
            {withoutArea > 0 && (
              <p className="text-muted">
                منطقتها غير معروفة: {formatNumber(withoutArea)}. نحددها نحن، ثم تظهر أجرتها.
              </p>
            )}
          </div>
          {children}
          {progress && (
            <p role="status">
              أُضيف {formatNumber(progress.created)}، ونكمل الباقي ({formatNumber(progress.left)}).
            </p>
          )}
          <FormError error={save.error} />
          {count > 0 ? (
            <div className="grid sm:justify-start">
              <Button
                variant="gold"
                size="main"
                busy={save.isPending}
                onClick={() => save.mutate(withDoubtful, { onSettled: onCreated })}
              >
                {created > 0 ? "أكمل الباقي" : "أضف الجاهز"} ({formatNumber(count)})
              </Button>
            </div>
          ) : (
            <p>لا سطر جاهز في هذا الملف. صحح ما تحته، ثم ارفعه من جديد.</p>
          )}
        </Panel>
      )}
    </>
  );
}

/** المرفوض كما كان في ملفه ومعه سببه: ينزّله وحده، يصححه، ويرفعه */
function Refused({ upload: { id, refused, refusedRows } }: { upload: Upload }) {
  const save = useMutation({
    mutationFn: () => ownFile(`/exports/my-upload?id=${id}&format=xlsx`),
  });
  return (
    <Panel>
      <PanelTitle
        aside={
          <Button variant="secondary" busy={save.isPending} onClick={() => save.mutate(undefined)}>
            <FileDown aria-hidden className="size-5" />
            نزّلها وحدها
          </Button>
        }
      >
        تحتاج تصحيحاً: {formatNumber(refused)}
      </PanelTitle>
      <p className="px-5 pb-3 text-muted">
        في الملف الذي ينزل هذه الأسطر وحدها، ومع كل سطر سببه. صححها فيه ثم ارفعه.
      </p>
      <FormError error={save.error} />
      <UploadRows rows={refusedRows} all={refused} why="ما ينقصه" />
    </Panel>
  );
}

function UploadRows({ rows, all, why }: { rows: Upload["refusedRows"]; all: number; why: string }) {
  return (
    <>
      <Table head={["السطر", "الزبون", why]}>
        {rows.map(({ line, name, phone, text }) => (
          <tr key={line}>
            <td data-beside className="tabular-nums">
              {formatNumber(line)}
            </td>
            <td>
              {name ?? "بلا اسم"}
              {phone && (
                <bdi dir="ltr" className="block text-xs text-muted">
                  {phone}
                </bdi>
              )}
            </td>
            <td className="max-md:basis-full">{inOrderWords(text)}</td>
          </tr>
        ))}
      </Table>
      {all > rows.length && (
        <p className="px-5 py-4 text-muted">و{formatNumber(all - rows.length)} غيرها في الملف.</p>
      )}
    </>
  );
}
