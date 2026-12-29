"use client";

import type { OwnDue, OwnOpening, OwnOpeningPage } from "@dahab/shared";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import {
  AmountField,
  Badge,
  Button,
  Dialog,
  FormActions,
  FormError,
  Headline,
  ListState,
  LoadMore,
  Notice,
  Panel,
  PanelTitle,
  Row,
  Rows,
  TextArea,
  TextField,
} from "@/components/ui";
import { RequestError } from "@/lib/api";
import { formObject } from "@/lib/form";
import { formatDate, formatMoney, formatNumber } from "@/lib/format";
import { useSave } from "@/lib/queries";
import { send } from "../api";
import { PortalPage } from "../shell/page";
import { oldBalanceOf } from "./old-balance";
import { ownDuesQuery, ownOpeningQuery } from "./queries";

/** ما كتبه عن سطر ولم يرسله بعد. تُرسل كلها معاً، فتكون قضية واحدة */
interface Objection {
  dueId: number | null;
  oldNumber: string | null;
  said: number;
  note: string;
}

export function OldBalancePage() {
  const query = useQuery(ownOpeningQuery);
  const page = query.data;
  const statement = page?.statement;
  const now = statement ? oldBalanceOf(statement) : 0;
  return (
    <PortalPage
      narrow
      title="رصيدك القديم"
      description={statement && `نُقل من ${statement.branchName}، ${formatDate(statement.openedAt)}`}
      back={{ href: "/money", label: "إلى المال" }}
      download={{ name: "my-money", filters: { kind: "opening" } }}
      header={
        statement && (
          <div className="pb-5">
            <Headline value={formatNumber(Math.abs(now))} label={now < 0 ? "عليك" : "لك"} />
          </div>
        )
      }
    >
      <Panel className="empty:hidden">
        <ListState
          query={query}
          empty={page !== undefined && !statement && page.requests.length === 0}
          emptyText="لا رصيد لك من النظام القديم."
        />
      </Panel>
      {page?.requests.map((request) => (
        <OldRequest key={request.id} request={request} />
      ))}
      {statement && <Statement statement={statement} />}
    </PortalPage>
  );
}

/** تصحيح ينقص حقه، أو طلب قديم وُجد. لا يدخل رصيده بلا موافقته */
function OldRequest({ request }: { request: OwnOpeningPage["requests"][number] }) {
  const save = useSave((agree: boolean) => send(`/opening/requests/${request.id}`, { agree }));
  const { amount, reason, shipment } = request;
  return (
    <Panel waiting className="grid gap-3 p-5">
      <h2 className="text-lg">
        {shipment
          ? `وجدنا طلباً لك من النظام القديم: ${shipment.oldNumber}`
          : `نريد أن ${(amount ?? 0) < 0 ? "ننقص من" : "نزيد على"} رصيدك القديم ${formatMoney(Math.abs(amount ?? 0))}`}
      </h2>
      <p>{reason}</p>
      {shipment && (
        <p className="font-semibold">
          مبلغه {formatMoney(shipment.cash)}
          {shipment.wasPaid && "، ونقول إنك قبضت ثمنه من قبل. إذا وافقت نوصله ولا ندفعه ثانية."}
        </p>
      )}
      <FormError error={save.error} />
      <div className="flex gap-2.5 *:flex-1 sm:*:flex-none">
        <Button busy={save.isPending} onClick={() => save.mutate(true)}>
          أوافق
        </Button>
        <Button variant="secondary" disabled={save.isPending} onClick={() => save.mutate(false)}>
          لا أوافق
        </Button>
      </div>
    </Panel>
  );
}

function stateText(statement: OwnOpening, isOpen: boolean): string {
  const { answer, isConfirmed, objections, answeredByName } = statement;
  if (answer === null) {
    return isOpen
      ? "راجع الأسطر. إذا كانت صحيحة فوافق عليها، وإذا وجدت خطأ فاكتب الصحيح بجانبه."
      : "انتهت مدة الاعتراض. وافق على الكشف ليُدفع لك، أو اكتب لنا من «المساعدة».";
  }
  if (!isConfirmed) return "وصل جوابك. نتصل بك لنتأكد من الرصيد، ثم يُدفع لك.";
  if (answer === "agreed") return `وافق ${answeredByName} على الكشف، وصار رصيدك جاهزاً للدفع.`;
  return objections.every(({ accepted }) => accepted !== null)
    ? "راجعنا اعتراضك، وما قبلناه منه دخل رصيدك."
    : "وصل اعتراضك. ما لا خلاف عليه يُدفع لك الآن، والباقي بعد أن نراجعه.";
}

function Statement({ statement }: { statement: OwnOpening }) {
  const [written, setWritten] = useState<readonly Objection[]>([]);
  const [writing, setWriting] = useState<OwnDue | "missing">();
  const query = useInfiniteQuery(ownDuesQuery({ kind: "opening" }));
  const dues = query.data?.pages.flatMap((page) => page.items) ?? [];
  const save = useSave((body: object) => send("/opening/answer", body));
  const isOpen = new Date() < new Date(statement.objectUntil);
  const objected = new Set(statement.objections.map(({ dueId }) => dueId));
  const now = oldBalanceOf(statement);
  const drop = (one: Objection) => setWritten(written.filter((other) => other !== one));
  // خطأ السيرفر عن سطر بعينه لا حقل له هنا
  const problem =
    save.error instanceof RequestError
      ? (Object.values(save.error.fields)[0] ?? save.error.message)
      : save.error?.message;
  return (
    <>
      <p>{stateText(statement, isOpen)}</p>
      {statement.objections.length > 0 && <Sent objections={statement.objections} />}
      <Panel>
        <PanelTitle>ما نقلناه</PanelTitle>
        <Rows>
          {dues.map((due) => {
            const mine = written.find(({ dueId }) => dueId === due.id);
            return (
              <Line
                key={due.id}
                title={due.number || (due.note ?? "رصيد")}
                detail={
                  mine
                    ? `تقول إن الصحيح ${formatNumber(Math.abs(mine.said))}، ولم يُرسل بعد`
                    : formatDate(due.at)
                }
                amount={due.amount}
              >
                {mine ? (
                  <Button variant="quiet" onClick={() => drop(mine)}>
                    تراجع
                  </Button>
                ) : (
                  isOpen &&
                  !objected.has(due.id) && (
                    <Button
                      variant="quiet"
                      aria-label={`${due.number || due.note}: فيه خطأ`}
                      onClick={() => setWriting(due)}
                    >
                      فيه خطأ
                    </Button>
                  )
                )}
              </Line>
            );
          })}
          {written
            .filter(({ dueId }) => dueId === null)
            .map((one) => (
              <Line
                key={one.oldNumber}
                title={one.oldNumber}
                detail="ليس في كشفك، ولم يُرسل بعد"
                amount={one.said}
              >
                <Button variant="quiet" onClick={() => drop(one)}>
                  تراجع
                </Button>
              </Line>
            ))}
        </Rows>
        <ListState query={query} empty={dues.length === 0} emptyText="لا أسطر في كشفك." />
        <LoadMore query={query} />
      </Panel>
      {isOpen && (
        <div>
          <Button variant="secondary" onClick={() => setWriting("missing")}>
            لي طلب ليس هنا
          </Button>
        </div>
      )}
      {problem && <Notice tone="bad">{problem}</Notice>}
      {written.length > 0 ? (
        <Button
          variant="gold"
          size="main"
          busy={save.isPending}
          onClick={() =>
            save.mutate(
              { answer: "objected", objections: written },
              { onSuccess: () => setWritten([]) },
            )
          }
        >
          {written.length === 1
            ? "أرسل اعتراضك"
            : `أرسل اعتراضاتك (${formatNumber(written.length)})`}
        </Button>
      ) : (
        statement.answer === null && (
          <Button
            variant="gold"
            size="main"
            busy={save.isPending}
            onClick={() => save.mutate({ answer: "agreed" })}
          >
            {now < 0 ? `أوافق، وعليّ ${formatMoney(-now)}` : `أوافق على ${formatMoney(now)}`}
          </Button>
        )
      )}
      {writing && (
        <ObjectionDialog
          due={writing === "missing" ? null : writing}
          onSave={(one) => {
            setWritten([...written, one]);
            setWriting(undefined);
          }}
          onClose={() => setWriting(undefined)}
        />
      )}
    </>
  );
}

const Line = ({
  title,
  detail,
  amount,
  children,
}: {
  title: ReactNode;
  detail: ReactNode;
  amount: number;
  children: ReactNode;
}) => (
  <Row
    title={title}
    detail={detail}
    aside={
      <>
        <bdi className={amount < 0 ? "font-bold text-bad" : "font-bold"}>
          {formatNumber(amount)}
        </bdi>
        {children}
      </>
    }
  />
);

const Sent = ({ objections }: { objections: OwnOpening["objections"] }) => (
  <Panel>
    <PanelTitle>ما اعترضت عليه</PanelTitle>
    <Rows>
      {objections.map(({ id, label, written, said, accepted }) => (
        <Row
          key={id}
          title={label}
          detail={`${written === null ? "لم يكن في كشفك" : `كان في الكشف ${formatNumber(Math.abs(written))}`}، وقلت ${formatNumber(Math.abs(said))}`}
          aside={
            accepted === null ? (
              <Badge tone="brand">نراجعه</Badge>
            ) : accepted === 0 ? (
              <Badge>لم يُقبل</Badge>
            ) : (
              <Badge tone="good">صار {formatNumber(Math.abs((written ?? 0) + accepted))}</Badge>
            )
          }
        />
      ))}
    </Rows>
  </Panel>
);

/** ما الصحيح؟ يُكتب موجباً دائماً، وما عليه يُرسل سالباً */
function ObjectionDialog({
  due,
  onSave,
  onClose,
}: {
  due: OwnDue | null;
  onSave: (one: Objection) => void;
  onClose: () => void;
}) {
  const written = due?.amount ?? 0;
  const isDebt = written < 0;
  const [amount, setAmount] = useState("");
  return (
    <Dialog
      title={due ? `ما الصحيح في «${due.number || (due.note ?? "رصيد")}»؟` : "طلب ليس في كشفي"}
      {...(due && {
        description: `كتبنا أن ${isDebt ? "عليك" : "لك"} ${formatMoney(Math.abs(written))}.`,
      })}
      onClose={onClose}
    >
      <form
        className="grid gap-4"
        onSubmit={(event) => {
          const { oldNumber, note } = formObject(event);
          onSave({
            dueId: due?.id ?? null,
            oldNumber: oldNumber?.trim() || null,
            said: isDebt ? -Number(amount) : Number(amount),
            note: note?.trim() ?? "",
          });
        }}
      >
        {!due && (
          <TextField label="رقمه على ملصقه أو وصله القديم" name="oldNumber" dir="ltr" required />
        )}
        <AmountField
          label={isDebt ? "كم عليك فعلاً؟ (د.ع)" : "كم لك فعلاً؟ (د.ع)"}
          name="said"
          min={0}
          required
          value={amount}
          onChange={(event) => setAmount(event.target.value)}
          hint={due ? undefined : "بعد أجرة التوصيل"}
        />
        <TextArea
          label="كيف تعرف ذلك؟"
          name="note"
          required
          minLength={5}
          rows={3}
          placeholder="مثل: عندي وصل رقم 81"
        />
        <FormActions
          save={{ error: null, isPending: false }}
          label="أضفه إلى اعتراضي"
          onCancel={onClose}
        />
      </form>
    </Dialog>
  );
}
