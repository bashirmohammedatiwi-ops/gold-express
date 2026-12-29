"use client";

import {
  inOrderWords,
  OWN_COMPENSATION_BASES,
  OWN_COMPENSATION_REASONS,
  OWN_COMPENSATION_STATES,
  type OwnCompensation,
} from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import {
  Button,
  ButtonLink,
  Dialog,
  FormActions,
  FormError,
  fieldErrors,
  Lines,
  ListState,
  Notice,
  Panel,
  TextArea,
  Ticket,
} from "@/components/ui";
import { formObject } from "@/lib/form";
import { formatMoment, formatMoney, formatNumber } from "@/lib/format";
import { useSave } from "@/lib/queries";
import { send } from "../api";
import { useCan } from "../queries";
import { PortalPage } from "../shell/page";
import { ownCompensationQuery } from "./queries";

type Answer = OwnCompensation["answers"][number];

/** تعويض واحد: كم، ولماذا، وكيف حُسب، ثم جوابه */
export function OneCompensation({ id }: { id: number }) {
  const query = useQuery(ownCompensationQuery(id));
  const one = query.data;
  const opens = useCan("shipments.read");
  return (
    <PortalPage
      narrow
      title={one ? inOrderWords(OWN_COMPENSATION_REASONS[one.reason]) : "التعويض"}
      description={one && (one.recipientName ?? one.number)}
      back={{ href: "/help", label: "إلى المساعدة" }}
      download={{ name: "my-compensation", filters: { id } }}
      actions={one && opens && <ButtonLink href={`/orders/${one.number}`}>افتح الطلب</ButtonLink>}
    >
      {one ? (
        <Decision one={one} />
      ) : (
        <Panel>
          <ListState query={query} empty={false} emptyText="" />
        </Panel>
      )}
    </PortalPage>
  );
}

/** ماذا يحدث إذا قبل، وإذا سكت. يُقال قبل الزر */
function whatHappens({ state, reason, answerBy, objectBy }: OwnCompensation): string {
  const isWhole = state === "answer" && (reason === "lost" || reason === "lost_return");
  const lines = [isWhole && "بعد القبول تصير البضاعة ملك الشركة."];
  if (state === "found" && answerBy) {
    lines.push(`إذا لم ترد حتى ${formatMoment(answerBy)} يبقى المبلغ لك، وتصير البضاعة للشركة.`);
  } else if (answerBy) {
    lines.push(
      `إذا قبلت دخل المبلغ حسابك الآن، وبلا رد يدخل ${formatMoment(answerBy)}.`,
      objectBy !== null && `ولك أن تعترض في الحالين حتى ${formatMoment(objectBy)}.`,
    );
  } else if (objectBy) lines.push(`لك أن تعترض حتى ${formatMoment(objectBy)}.`);
  return lines.filter(Boolean).join(" ");
}

function Decision({ one }: { one: OwnCompensation }) {
  const [isObjecting, setObjecting] = useState(false);
  const save = useSave((body: { answer: Answer; note: string | null }) =>
    send(`/compensations/${one.id}/answer`, body),
  );
  const { amount, paidAmount, basis, why, state, answers, waitsForName } = one;
  const labels: Record<Answer, string> = {
    accept: amount === null ? "أقبل" : `أقبل ${formatMoney(amount)}`,
    object: "أعترض",
    take_back: "أسترجع الطلب وأعيد المبلغ",
    keep: "أحتفظ بالمبلغ",
  };
  const then = whatHappens(one);
  return (
    <>
      <Ticket>
        <p className="text-muted">{inOrderWords(OWN_COMPENSATION_STATES[state])}</p>
        {amount !== null && (
          <p className="figure text-5xl">
            {formatNumber(amount)} <span className="text-lg text-muted">د.ع</span>
          </p>
        )}
        {why && <p className="mt-1 font-semibold">{why}</p>}
        <div className="mt-3 max-w-xl">
          <Lines
            items={[
              ["كيف حُسب", inOrderWords(OWN_COMPENSATION_BASES[basis])],
              ...(paidAmount ? [["دخل حسابك", formatMoney(paidAmount)] as const] : []),
            ]}
          />
        </div>
      </Ticket>
      {waitsForName && <Notice tone="neutral">ينتظر رد {waitsForName}.</Notice>}
      {then && <p>{then}</p>}
      <FormError error={!isObjecting && save.error} />
      {answers.length > 0 && (
        <div className="flex flex-wrap gap-2.5">
          {answers.map((answer) => (
            <Button
              key={answer}
              size="main"
              variant={answer === "accept" ? "gold" : "secondary"}
              disabled={save.isPending}
              onClick={() =>
                answer === "object" ? setObjecting(true) : save.mutate({ answer, note: null })
              }
            >
              {labels[answer]}
            </Button>
          ))}
        </div>
      )}
      {isObjecting && (
        <Dialog
          title="لماذا تعترض؟"
          description="ينظر فيه شخص لم يشارك في القرار."
          onClose={() => setObjecting(false)}
        >
          <form
            className="grid gap-4"
            onSubmit={(event) =>
              save.mutate(
                { answer: "object", note: formObject(event).note ?? "" },
                { onSuccess: () => setObjecting(false) },
              )
            }
          >
            <TextArea
              label="السبب، والمبلغ الذي تراه صحيحاً"
              name="note"
              rows={4}
              required
              error={fieldErrors(save.error).note}
            />
            <FormActions save={save} label="أرسل الاعتراض" onCancel={() => setObjecting(false)} />
          </form>
        </Dialog>
      )}
    </>
  );
}
