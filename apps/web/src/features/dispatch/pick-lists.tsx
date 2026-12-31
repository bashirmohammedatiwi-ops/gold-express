import { Button, Dialog, Row, Rows } from "@/components/ui";
import { formatNumber } from "@/lib/format";
import type { PickedOne, Refused } from "./use-picker";

/** من مسح قطعة ليست من الكومة يخرجها وحدها، ولا يبدأ من جديد */
export const PickedDialog = ({
  picked,
  onDrop,
  onClose,
}: {
  picked: PickedOne[];
  onDrop: (number: string) => void;
  onClose: () => void;
}) => (
  <Dialog
    title={`في القائمة: ${formatNumber(picked.length)}`}
    description="لم تُسند بعد. أخرج ما ليس له"
    onClose={onClose}
  >
    <Rows>
      {picked.toReversed().map(({ number, name }) => (
        <Row
          key={number}
          title={
            <bdi dir="ltr" className="wrap-anywhere">
              {number}
            </bdi>
          }
          detail={<bdi className="wrap-anywhere">{name}</bdi>}
          aside={
            <Button variant="quiet" aria-label={`أخرج ${number}`} onClick={() => onDrop(number)}>
              أخرجها
            </Button>
          }
        />
      ))}
    </Rows>
  </Dialog>
);

export const RefusedDialog = ({
  refused,
  onClose,
}: {
  refused: Refused[];
  onClose: () => void;
}) => (
  <Dialog
    title={`لم تدخل القائمة: ${formatNumber(refused.length)}`}
    description="عالج السبب ثم امسحها ثانية"
    onClose={onClose}
  >
    <Rows>
      {refused.map(({ code, message }) => (
        <Row
          key={code}
          title={
            <bdi dir="ltr" className="wrap-anywhere">
              {code}
            </bdi>
          }
          detail={<span className="text-bad wrap-anywhere">{message}</span>}
        />
      ))}
    </Rows>
  </Dialog>
);
