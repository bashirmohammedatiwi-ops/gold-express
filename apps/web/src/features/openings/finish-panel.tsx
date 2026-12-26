"use client";

import { can, counted, type Opening, type OpeningCheckCode } from "@dahab/shared";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { NoteDialog } from "@/components/note-dialog";
import {
  Button,
  CheckLine,
  Dialog,
  FormActions,
  FormError,
  Lines,
  WorkPanel,
} from "@/components/ui";
import { api } from "@/lib/api";
import { formatNumber } from "@/lib/format";
import { useMe, useSave } from "@/lib/queries";
import { directed } from "./figures-panel";

/** ما يصح قبل توقيع المدير. أرقام الإدارة واتصالاتها تأتي بعده */
const BEFORE_SIGNING: readonly OpeningCheckCode[] = ["files", "merchants"];

/** آخر الليلة: المدير يوقّع، ثم الإدارة توافق. وبعدها لا يرجع إلا بإلغاء مكتوب */
export function FinishPanel({ opening }: { opening: Opening }) {
  const me = useMe();
  const { status } = opening;
  const mayApprove = can(me, "openings.approve");
  const isOpen = status === "draft" || status === "signed";
  if (status === "draft" && me.branchId === opening.branchId && can(me, "openings.sign")) {
    return <SignPanel opening={opening} />;
  }
  if (isOpen && mayApprove) return <ApprovePanel opening={opening} />;
  // بعد أرقام الإدارة يحذفها من يوافق وحده
  if (isOpen && can(me, "openings.prepare") && !opening.figures)
    return <RemoveButton opening={opening} />;
  return status === "approved" && mayApprove ? <CancelButton opening={opening} /> : null;
}

function SignPanel({ opening: { id, checks, counts } }: { opening: Opening }) {
  const [isSure, setSure] = useState(false);
  const sign = useSave(() =>
    api(`/openings/${id}/sign`, { method: "POST", body: { nothingOnTheWay: true } }),
  );
  const isCounted = counts.some(({ isCourier }) => !isCourier) && counts.every((c) => c.isCounted);
  const isReady =
    isCounted && checks.every(({ code, isOk }) => isOk || !BEFORE_SIGNING.includes(code));
  return (
    <WorkPanel
      actions={
        <>
          <FormError error={sign.error} />
          <Button
            size="main"
            variant="gold"
            disabled={!isReady || !isSure}
            busy={sign.isPending}
            onClick={() => sign.mutate(undefined)}
          >
            أوقّع على نقل فرعي
          </Button>
        </>
      }
    >
      <h2 className="text-lg">توقيع مدير الفرع</h2>
      <p>
        {isReady
          ? "الملفات صحيحة، وكل صندوق عُدّ أمام شاهد. أي تغيير بعد توقيعك يمحوه."
          : "توقّع بعد أن تصح الملفات، ويصير لكل تاجر حساب، ويُعدّ كل صندوق أمام شاهد."}
      </p>
      <CheckLine checked={isSure} onChange={setSure}>
        لا نقد في الطريق: لم يخرج مبلغ إلى تاجر أو فرع ولم يصل بعد
      </CheckLine>
    </WorkPanel>
  );
}

function ApprovePanel({ opening }: { opening: Opening }) {
  const { id, checks, branchName, scans, files, figures } = opening;
  const [asking, setAsking] = useState(false);
  const approve = useSave(() => api(`/openings/${id}/approve`, { method: "POST" }));
  const left = checks.filter(({ isOk }) => !isOk).length;
  const merchants = files.find(({ kind }) => kind === "merchants")?.rows ?? 0;
  return (
    <WorkPanel
      actions={
        <Button size="main" variant="gold" disabled={left > 0} onClick={() => setAsking(true)}>
          {`وافق، وينقل ${branchName} الآن`}
        </Button>
      }
      more={<RemoveButton opening={opening} />}
    >
      <h2 className="text-lg">موافقة الإدارة</h2>
      <p>
        {left > 0
          ? `بقي ${formatNumber(left)} من الخطوات. الزر يعمل حين تتم كلها.`
          : "بعد موافقتك تدخل الأرصدة في الدفتر، ويعمل الفرع على الجديد."}
      </p>
      {figures && (
        <Lines
          items={[
            ["الشحنات", formatNumber(scans.inFile)],
            ["التجار", formatNumber(merchants)],
            ["مجموع الأرصدة", directed("merchants", movedOf(figures))],
          ]}
        />
      )}
      {asking && (
        <Dialog
          title={`نقل ${branchName} إلى الجديد`}
          description="تدخل كل الأرصدة والشحنات دفعة واحدة"
          onClose={() => setAsking(false)}
        >
          <form
            onSubmit={(event) => {
              event.preventDefault();
              approve.mutate(undefined, { onSuccess: () => setAsking(false) });
            }}
            className="grid gap-4"
          >
            <p>
              تدخل {counted(scans.inFile, "shipment")}، ويبدأ العمل عليها من الجديد. يمكن الإلغاء
              لاحقاً ما دام لم يُسجل عمل أو نقد عليها.
            </p>
            <FormActions save={approve} label="أوافق" onCancel={() => setAsking(false)} />
          </form>
        </Dialog>
      )}
    </WorkPanel>
  );
}

/** ما يدخل الدفتر هو رقم الملفات. ورقم الإدارة هو نفسه إذا لم يكن بينهما فرق */
const movedOf = ({ merchants, gaps }: NonNullable<Opening["figures"]>): number =>
  gaps.find(({ code }) => code === "merchants")?.batch ?? merchants;

/** قبل الموافقة لا أثر لها في الدفتر، فتُمحى ليُبدأ من جديد */
function RemoveButton({ opening: { id, branchName } }: { opening: Opening }) {
  const router = useRouter();
  const me = useMe();
  const [asking, setAsking] = useState(false);
  const remove = useSave(() => api(`/openings/${id}`, { method: "DELETE" }));
  return (
    <>
      <Button variant="danger" className="self-start" onClick={() => setAsking(true)}>
        احذف كل ما رُفع وابدأ من جديد
      </Button>
      {asking && (
        <Dialog
          title={`حذف دفعة ${branchName}`}
          description="تُمحى الملفات والمسح والعدّ. لا شيء منها دخل الدفتر"
          onClose={() => setAsking(false)}
        >
          <form
            onSubmit={(event) => {
              event.preventDefault();
              remove.mutate(undefined, {
                onSuccess: () => router.replace(me.branchId ? "/openings" : "/settings/openings"),
              });
            }}
          >
            <FormActions save={remove} label="احذفها" onCancel={() => setAsking(false)} />
          </form>
        </Dialog>
      )}
    </>
  );
}

function CancelButton({ opening: { id, branchName } }: { opening: Opening }) {
  const [asking, setAsking] = useState(false);
  return (
    <>
      <Button variant="danger" className="self-start" onClick={() => setAsking(true)}>
        ألغِ النقل وارجع إلى القديم
      </Button>
      {asking && (
        <NoteDialog
          path={`/openings/${id}/cancel`}
          field="reason"
          title={`إلغاء نقل ${branchName}`}
          description="يصح ما دام لم يُسجل عمل أو نقد بعد النقل. تُعكس كل القيود، وتُلغى شحناته"
          label="السبب"
          action="ألغِ النقل"
          onClose={() => setAsking(false)}
        />
      )}
    </>
  );
}
