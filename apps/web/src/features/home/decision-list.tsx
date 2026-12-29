import { CircleCheck } from "lucide-react";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { ButtonLink, Dot, IconTile, More, Row, Rows } from "@/components/ui";
import { formatNumber } from "@/lib/format";
import { DecisionFocus } from "./decision-focus";
import { DecisionHealth, type Health, incomplete } from "./decision-health";
import type { Decision } from "./decisions";
import { HomeShortcuts } from "./home-shortcuts";

/** ما يسعه النظر أول ما تُفتح الرئيسية. الباقي خلفه بضغطة */
const NOW = 3;
const WEIGHTS: Record<Decision["tone"], number> = { bad: 0, warn: 1, brand: 2 };

/** المتأخر والخطر أولاً، وما يُعلم به ولا ينتظر آخراً. والباقي بترتيبه */
export const byWeight = (items: Decision[]): Decision[] =>
  items.toSorted((a, b) => WEIGHTS[a.tone] - WEIGHTS[b.tone]);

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
      <HomeShortcuts branchOnly />
      <DecisionHealth health={health} />
      {show && (
        <DecisionFocus items={items}>
          {(visible) => <CompactDecisions items={visible} />}
        </DecisionFocus>
      )}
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
    {items.map(({ key, icon, tone, title, detail, action, href }, index) => (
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
    ))}
  </Rows>
);
