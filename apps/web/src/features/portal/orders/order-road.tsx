import { inOrderWords, OWN_PLACES, type OwnShipment } from "@dahab/shared";
import { StepsLine } from "@/components/steps-line";
import { asIs, PATH, type Say, whereIs } from "./where";

/** أين هو الآن: جملة كبيرة، وتحتها الأماكن الأربعة. ما خرج من الطريق تكفيه الجملة */
export function OrderRoad({ order, say = asIs }: { order: OwnShipment; say?: Say }) {
  const at = (PATH as readonly string[]).indexOf(order.place);
  return (
    <div className="grid gap-5 pb-5">
      <p className="figure text-2xl leading-snug sm:text-3xl">{say(whereIs(order))}</p>
      {order.back?.why && <p className="text-muted">السبب: {inOrderWords(order.back.why)}</p>}
      {at >= 0 && (
        <div className="max-w-2xl">
          <StepsLine
            label="طريق الطلب"
            isDone={order.place === "arrived"}
            steps={PATH.map((place, index) => ({
              label: say(OWN_PLACES[place]),
              state: index < at ? "done" : index === at ? "now" : "next",
            }))}
          />
        </div>
      )}
    </div>
  );
}
