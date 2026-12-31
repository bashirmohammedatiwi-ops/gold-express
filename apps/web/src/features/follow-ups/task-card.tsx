import { CALL_PARTIES, CALLS, type FollowUpTask, type NextFollowUp } from "@dahab/shared";
import { Phone } from "lucide-react";
import { useState } from "react";
import { Beside } from "@/components/beside";
import { Button, ButtonLink, FormError, WorkPanel } from "@/components/ui";
import { OperationDialog } from "@/features/shipments/operation-dialog";
import { formatMoment, formatNumber } from "@/lib/format";
import { type CallInput, CallResults } from "./call-results";
import { whatHappened, whyCall } from "./follow-up-text";
import { HeldUntil, TaskDetails } from "./task-details";

/** المهمة المحجوزة له: ما حدث، وبمن يتصل، وما قيل له */
export function TaskCard({
  task,
  busy,
  error,
  onCall,
  onRelease,
  onConfirmed,
}: {
  task: FollowUpTask;
  busy: boolean;
  error: Error | null;
  onCall: (call: CallInput) => void;
  onRelease: () => void;
  onConfirmed: () => void;
}) {
  const [called, setCalled] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const { party, unanswered } = task;
  const name = party === "customer" ? task.recipientName : task.merchantName;
  const why = whyCall(task);
  const isHeld = () => !busy && Date.parse(task.heldUntil) > Date.now();
  return (
    <Beside label="الشحنة والاتصالات السابقة" details={<TaskDetails task={task} />}>
      {(folded) => (
        <WorkPanel>
          <HeldUntil until={task.heldUntil} />
          <p className="leading-relaxed wrap-anywhere sm:text-lg">
            {whatHappened(task)}
            {why && <b className="block">{why}</b>}
          </p>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
            <div className="min-w-0 wrap-anywhere">
              <p className="text-sm text-muted">
                {CALL_PARTIES[party]} · شحنة{" "}
                <bdi dir="ltr" className="tabular-nums">
                  {task.number}
                </bdi>
              </p>
              <p className="text-xl font-bold">{name ?? CALL_PARTIES[party]}</p>
            </div>
            {party === "customer" && unanswered < CALLS && (
              <span className="rounded-pill bg-sand px-3 py-1 text-sm font-semibold">
                الاتصال {formatNumber(unanswered + 1)} من {formatNumber(CALLS)}
              </span>
            )}
          </div>
          <div className="flex flex-wrap gap-2.5">
            {task.phones.map((phone, index) => (
              <ButtonLink
                key={phone}
                href={`tel:${phone}`}
                size="main"
                variant={called || index < task.phones.length - 1 ? "secondary" : "gold"}
                className="grow max-sm:w-full max-sm:px-2!"
                aria-disabled={busy}
                onClick={(event) => {
                  if (!isHeld()) event.preventDefault();
                  else setCalled(true);
                }}
              >
                <Phone aria-hidden className="size-5" />
                اتصل
                <bdi dir="ltr" className="tabular-nums">
                  {phone}
                </bdi>
              </ButtonLink>
            ))}
          </div>
          {!task.phones.length && <p role="alert">لا يتوفر رقم للاتصال. أعد المهمة إلى القائمة.</p>}
          {called && <CallResults task={task} busy={busy} onSave={onCall} />}
          <FormError error={error} />
          {folded}
          <div className="flex flex-wrap items-center gap-2.5 border-t border-line pt-4">
            {task.canConfirmReturn && (
              <Button
                variant="secondary"
                className="h-auto! min-h-11 max-w-full whitespace-normal!"
                disabled={busy}
                onClick={() => {
                  if (isHeld()) setConfirming(true);
                }}
              >
                انتهت زياراتها، أكّد راجعها
              </Button>
            )}
            <Button variant="quiet" disabled={busy} onClick={onRelease}>
              أعدها إلى القائمة
            </Button>
          </div>
          {confirming && (
            <OperationDialog
              number={task.number}
              operation="confirm_return"
              onDone={onConfirmed}
              onClose={() => setConfirming(false)}
            />
          )}
        </WorkPanel>
      )}
    </Beside>
  );
}

export function NoTask({
  state: { waiting, later, nextAt },
  onTake,
}: {
  state: NextFollowUp;
  onTake: () => void;
}) {
  return (
    <WorkPanel
      actions={
        waiting > 0 && (
          <Button variant="gold" size="main" onClick={onTake}>
            خذ المهمة التالية
          </Button>
        )
      }
    >
      <p>
        <span className="figure block text-5xl leading-tight">{formatNumber(waiting)}</span>
        <span className="text-lg font-semibold">
          {waiting > 0 ? "تنتظر الآن، والأهم أولاً" : "لا مهمة تنتظر الآن"}
        </span>
      </p>
      {later > 0 && nextAt && (
        <p className="text-muted">
          {formatNumber(later)} لم يحن وقتها، وأقربها {formatMoment(nextAt)}.
        </p>
      )}
    </WorkPanel>
  );
}
