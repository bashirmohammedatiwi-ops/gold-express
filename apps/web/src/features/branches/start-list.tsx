import {
  advice,
  BRANCH_NEED_CODES,
  BRANCH_NEEDS,
  type Branch,
  type BranchNeed,
  type BranchNeeds,
  blocking,
  counted,
} from "@dahab/shared";
import clsx from "clsx";
import type { ReactNode } from "react";
import { Badge, Button, ButtonLink, More, Panel, PanelTitle } from "@/components/ui";
import { queryString } from "@/lib/api";
import { formatNumber } from "@/lib/format";
import { useHiddenAdvice } from "./hidden-advice";
import { NeedList } from "./need-list";

const NAMED = 2;

/** شاشة كل سطر نفسها لا قسمها، مفتوحة على هذا الفرع وعلى ما ينقصه */
function placeOf(need: BranchNeed, { id, governorate }: Branch): [action: string, href: string] {
  const at = queryString({ branchId: id });
  switch (need) {
    case "areas":
      return ["أضفها", `/settings/areas${queryString({ governorate })}`];
    case "prices":
      return ["حددها", "/settings/prices"];
    case "covered":
      return ["وزّعها", `/dispatch/areas${queryString({ branchId: id, gap: "no_courier" })}`];
    case "commission":
      return ["حدده", `/couriers${at}`];
    case "box":
      return ["عدّه", "/box"];
    case "merchants":
      return ["أضفه", `/merchants${at}`];
    case "routes":
      return ["أضف", `/branches/routes${at}`];
    case "phone":
    case "emergency":
      return ["اكتبه", `/branches/${id}/edit`];
    default:
      return ["أضف", `/users${at}`];
  }
}

/** رقم ما ينقص أو اسمه، حيث يُعرف */
function stateOf(need: BranchNeed, { unpriced, uncovered, unpaid, unpaidCount }: BranchNeeds) {
  if (need === "prices" && unpriced > 0) return `بلا سعر: ${counted(unpriced, "area")}`;
  if (need === "covered") return `بلا مندوب: ${counted(uncovered, "area")}`;
  if (need !== "commission") return undefined;
  if (unpaid.length === 0)
    return unpaidCount > 0 ? `بلا أجر: ${counted(unpaidCount, "courier")}` : undefined;
  const names = unpaid.slice(0, NAMED).map(({ name }) => name);
  return `بلا أجر: ${names.join("، ")}${unpaid.length > NAMED ? "، وغيرهم" : ""}`;
}

/** لا يُطلب قبل وقته: سعر بلا مناطق، وأجر مندوب لم يُضف، وعدّ بلا من يعدّ */
const isLater = (need: BranchNeed, { missing, areas, areasAtOpening }: BranchNeeds): boolean =>
  (need === "prices" && areas + areasAtOpening.length === 0) ||
  (need === "commission" && missing.includes("courier")) ||
  (need === "covered" && areas === 0) ||
  (need === "box" && missing.includes("cashier"));

/** ما ينقص فرعاً الآن. اللازم وحده يمنع «جاهز»، والنصائح يخفيها المدير إذا أراد */
export function StartList({
  branch,
  needs,
  isHome,
  fixOf,
  children,
}: {
  branch: Branch;
  needs: BranchNeeds;
  /** صاحبه يقرؤه في رئيسيته، فنخاطبه */
  isHome: boolean;
  /** زر من الشاشة نفسها بدل رابط السطر */
  fixOf?: (need: BranchNeed) => ReactNode;
  children?: ReactNode;
}) {
  const [isHidden, toggle] = useHiddenAdvice(branch.id);
  const now = needs.missing.filter((need) => !isLater(need, needs));
  const required = blocking(now);
  const advised = advice(now);
  // النصيحة لمن يقدر على شيء منها. الإدارة العليا مثلاً تتابع ولا تغيّر، فلا تشغلها
  const tips = advised.some((need) => !needs.doers[need]) ? advised : [];
  const done = BRANCH_NEED_CODES.filter((need) => !needs.missing.includes(need));
  const isReady = required.length === 0;
  const isWorking = branch.stage !== "not_started";
  if (isWorking && isReady && (tips.length === 0 || (isHome && isHidden))) return null;

  const lines = (shown: readonly BranchNeed[]) => (
    <NeedList
      needs={shown}
      isDone={() => false}
      detailOf={(need) => {
        const who = needs.doers[need];
        const state = stateOf(need, needs) ?? BRANCH_NEEDS[need].why;
        return who ? `${state} · ${whoDoes(who)}` : state;
      }}
      fixOf={(need) => {
        if (needs.doers[need]) return null;
        const [action, href] = placeOf(need, branch);
        return fixOf?.(need) || <ButtonLink href={href}>{action}</ButtonLink>;
      }}
    />
  );
  /** بجانب بعضهما حيث يتسع العرض. في صفحة فرع لم يبدأ نصفه للمحطات */
  const isBeside = isWorking && required.length > 0 && tips.length > 0 && !isHidden;
  return (
    <Panel waiting={!isReady || !isWorking}>
      <PanelTitle
        aside={
          <Badge tone={isReady ? "good" : "warn"}>
            {isReady ? "جاهز" : `بقي ${formatNumber(required.length)}`}
          </Badge>
        }
      >
        {isHome ? "ابدأ فرعك" : `بداية ${branch.name}`}
      </PanelTitle>
      <div className={clsx(isBeside && "grid items-start lg:grid-cols-2")}>
        {required.length > 0 && (
          <div>
            <p className="flex min-h-11 items-center px-5 text-sm text-muted">
              لا يعمل الفرع بدونها:
            </p>
            {lines(required)}
          </div>
        )}
        {tips.length > 0 && (
          <div className={clsx(isBeside && "max-lg:border-t max-lg:border-line max-lg:pt-2")}>
            <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 px-5 text-sm text-muted">
              <p>{isHidden ? `نصائح: ${formatNumber(tips.length)}` : "نصائح، ويعمل بدونها:"}</p>
              <Button variant="quiet" className="-me-4" onClick={toggle}>
                {isHidden ? "أظهر النصائح" : "أخفِ النصائح"}
              </Button>
            </div>
            {!isHidden && lines(tips)}
          </div>
        )}
      </div>
      {done.length > 0 && (
        <div className="border-t border-line px-5 py-1.5">
          <More label={`اكتمل: ${formatNumber(done.length)}`}>
            <div className="-mx-5">
              <NeedList needs={done} isDone={() => true} />
            </div>
          </More>
        </div>
      )}
      {children}
    </Panel>
  );
}

const whoDoes = (roles: readonly string[]): string =>
  roles.length > 0 ? `يكمله: ${roles.join(" أو ")}` : "لا أحد يكمله بعد. اسأل الإدارة العامة";
