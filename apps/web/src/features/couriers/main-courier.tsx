"use client";

import { type CourierDay, type CourierRow, DAY_STATE_LABELS } from "@dahab/shared";
import Link from "next/link";
import {
  Dialog,
  Dot,
  FormActions,
  fieldErrors,
  Notice,
  Panel,
  PanelTitle,
  Row,
  Rows,
  SelectField,
  textLink,
} from "@/components/ui";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { useSave } from "@/lib/queries";

/** من فوقه، بكلمتين تحت اسمه. null لمن يعمل وحده */
export const underText = (mainName: string | null | undefined): string | null =>
  mainName ? `تحت ${mainName}` : null;

/** تحت من يعمل. مستوى واحد: من فوقه أحد لا يُختار، ومن تحته أحد لا يصير تحت غيره */
export function MainCourierDialog({
  courier,
  couriers,
  onClose,
}: {
  courier: CourierRow;
  couriers: CourierRow[];
  onClose: () => void;
}) {
  const save = useSave((mainCourierId: string | null) =>
    api(`/couriers/${courier.courierId}/main`, { method: "PUT", body: { mainCourierId } }),
  );
  const under = couriers.filter(({ main }) => main?.id === courier.courierId);
  const possible = couriers.filter(
    ({ courierId, isActive, main }) => courierId !== courier.courierId && isActive && !main,
  );
  return (
    <Dialog title={`المندوب الرئيسي لـ ${courier.courierName}`} onClose={onClose}>
      {under.length > 0 ? (
        <Notice tone="neutral">
          هو نفسه مندوب رئيسي، ويعمل تحته {under.map((one) => one.courierName).join("، ")}.
        </Notice>
      ) : (
        <form
          onSubmit={(event) =>
            save.mutate(formObject(event).mainCourierId || null, { onSuccess: onClose })
          }
          className="grid gap-4"
        >
          <SelectField
            label="يعمل تحت"
            name="mainCourierId"
            defaultValue={courier.main?.id ?? ""}
            hint="شحناته بعهدته هو. نقدها وعمولتها على الرئيسي، ويُعدّ نقدهما معاً. يسري من التسليم القادم."
            error={fieldErrors(save.error).mainCourierId}
          >
            <option value="">لا أحد، يعمل وحده</option>
            {possible.map(({ courierId, courierName }) => (
              <option key={courierId} value={courierId}>
                {courierName}
              </option>
            ))}
          </SelectField>
          <FormActions save={save} label="حفظ" onCancel={onClose} />
        </form>
      )}
    </Dialog>
  );
}

/** في يوم المندوب: على من نقده، ومن تحته وهل انتهى يومهم */
export function CourierTeamPanel({ day: { main, team } }: { day: CourierDay }) {
  if (main) {
    return (
      <Notice tone="neutral">
        يعمل تحت{" "}
        <Link href={`/couriers/${main.id}`} className={textLink}>
          {main.name}
        </Link>
        ، وما يقبضه عليه ويُعدّ معه.
      </Notice>
    );
  }
  if (team.length === 0) return null;
  return (
    <Panel>
      <PanelTitle>يعمل تحته</PanelTitle>
      <Rows>
        {team.map(({ courierId, courierName, state }) => (
          <Row
            key={courierId}
            mark={<Dot tone={state === "working" ? "warn" : "none"} />}
            title={courierName}
            detail={DAY_STATE_LABELS[state]}
            href={`/couriers/${courierId}`}
          />
        ))}
      </Rows>
    </Panel>
  );
}
