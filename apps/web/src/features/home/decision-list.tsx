import { CircleCheck } from "lucide-react";
import { usePathname } from "next/navigation";
import { type ReactNode, useId } from "react";
import { ButtonLink, Dot, IconTile, More, Row, Rows } from "@/components/ui";
import { formatNumber } from "@/lib/format";
import { DecisionFocus, isCourierEmergency } from "./decision-focus";
import { DecisionHealth, type Health, incomplete } from "./decision-health";
import type { Decision } from "./decisions";
import { HomeShortcuts } from "./home-shortcuts";

/** ما يسعه النظر أول ما تُفتح الرئيسية. الباقي خلفه بضغطة */
const NOW = 3;
const WEIGHTS: Record<Decision["tone"], number> = { bad: 0, warn: 1, brand: 2 };

/** المتأخر والخطر أولاً، وما يُعلم به ولا ينتظر آخراً. والباقي بترتيبه */
const weight = (item: Decision) => (isCourierEmergency(item) ? -1 : WEIGHTS[item.tone]);
export const byWeight = (items: Decision[]): Decision[] =>
  items.toSorted((a, b) => weight(a) - weight(b));

/** ما ينتظر قراره: ثلاثة، وبقيتها مطوية وعددها مكتوب */
export function DecisionList({ items, health }: { items: Decision[]; health: Health }) {
  const show = items.length > 0 || !incomplete(health);
  if (usePathname() !== "/")
    return (
      <>
        <DecisionHealth health={health} />
        {show && <CompactDecisions items={items} />}
      </>
    );
  return (
    <>
      <DecisionHealth health={health} />
      {show && (
        <DecisionFocus items={items}>
          {(visible) => <CompactDecisions items={visible} />}
        </DecisionFocus>
      )}
      {/* بعد ما ينتظر: على الهاتف كانت تدفع المندوب الواقف إلى تحت الشاشة */}
      <HomeShortcuts branchOnly />
    </>
  );
}

export function CompactDecisions({ items }: { items: Decision[] }) {
  if (items.length === 0) {
    return (
      <p className="flex items-center gap-2 px-5 py-10 text-good">
        <CircleCheck aria-hidden className="size-5" />
        لا شيء ينتظر قراراً الآن.
      </p>
    );
  }
  const sorted = byWeight(items);
  return (
    <>
      <DecisionRows items={sorted.slice(0, NOW)} withGold />
      <RestOf count={sorted.length - NOW}>
        <div className="-mx-5">
          <DecisionRows items={sorted.slice(NOW)} />
        </div>
      </RestOf>
    </>
  );
}

export const RestOf = ({ count, children }: { count: number; children: ReactNode }) =>
  count > 0 && (
    <div className="border-t border-line px-5 py-1.5">
      <More label={`ينتظر أيضاً: ${formatNumber(count)}`}>{children}</More>
    </div>
  );

const DecisionRows = ({ items, withGold = false }: { items: Decision[]; withGold?: boolean }) => (
  <Rows>
    {items.map((item, index) => {
      if (isCourierEmergency(item)) return <UrgentReport key={item.key} item={item} />;
      const { key, icon, tone, title, detail, action, href } = item;
      return (
        <Row
          key={key}
          mark={
            <>
              {/* على الهاتف العرض للكلام */}
              <span className="sm:hidden">
                <Dot tone={tone} />
              </span>
              <span className="max-sm:hidden">
                <IconTile icon={icon} tone={tone} />
              </span>
            </>
          }
          title={title}
          detail={detail}
          aside={
            <ButtonLink
              prefetch={false}
              href={href}
              variant={withGold && index === 0 ? "gold" : "secondary"}
            >
              {action}
            </ButtonLink>
          }
        />
      );
    })}
  </Rows>
);

function UrgentReport({ item: { icon: Icon, title, detail, action, href } }: { item: Decision }) {
  const description = useId();
  return (
    <li className="py-2.5">
      <div className="flex flex-wrap items-center gap-3 rounded-control border-s-4 border-bad bg-bad-wash p-3">
        <div
          id={description}
          aria-live="polite"
          aria-atomic="true"
          className="min-w-0 grow basis-52 wrap-anywhere"
        >
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="inline-flex items-center gap-1.5 text-sm font-bold text-bad">
              <Icon aria-hidden className="size-5" />
              عاجل
            </span>
            <b>{title}</b>
          </div>
          {detail && <p className="mt-1 text-sm text-ink">{detail}</p>}
        </div>
        <ButtonLink
          prefetch={false}
          href={href}
          variant="gold"
          aria-describedby={description}
          className="max-sm:w-full"
        >
          {action}
        </ButtonLink>
      </div>
    </li>
  );
}
