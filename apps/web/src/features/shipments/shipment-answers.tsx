import {
  DELIVERED_STATUSES,
  holderText,
  moneyText,
  moneyTurn,
  reasonShown,
  type Shipment,
  STATUS_LABELS,
  turnOf,
} from "@dahab/shared";
import {
  Banknote,
  CircleCheck,
  CircleX,
  type LucideIcon,
  Package,
  PackageX,
  Truck,
  Undo2,
  UserRound,
} from "lucide-react";
import type { ReactNode } from "react";
import { IconTile, type TileTone } from "@/components/ui";
import { formatDate, formatMoment, formatNumber } from "@/lib/format";
import { MoneyPapers } from "./money-papers";
import { WhatHappened } from "./what-happened";

/** أول ما يُسأل عنه، بثلاثة أجوبة: أين هي، وعلى من الدور، وأين مالها. ثم زر واحد لما يحدث لها */
export function ShipmentAnswers({ shipment }: { shipment: Shipment }) {
  const { money } = shipment;
  const turn = turnOf(shipment) ?? moneyTurn(money);
  const [who, does] = splitTurn(turn);
  return (
    <section
      aria-label="أين هي ومالها"
      className={`flex flex-col gap-4.5 rounded-panel p-4.5 lg:flex-row lg:items-center ${turn ? "bg-gold-wash" : "bg-sand"}`}
    >
      <dl className="grid flex-1 items-start gap-x-5 gap-y-4.5 lg:grid-cols-3">
        <Answer {...lookOf(shipment)} question="أين هي؟" answer={placeOf(shipment)}>
          {STATUS_LABELS[shipment.status]} منذ {formatMoment(shipment.statusChangedAt)}
          {!isDelivered(shipment) && <p>{progressOf(shipment)}</p>}
        </Answer>
        <Answer icon={UserRound} question="على من الدور؟" answer={who ?? "انتهى أمرها"}>
          {does}
        </Answer>
        <Answer
          icon={Banknote}
          question="أين مالها؟"
          answer={moneyText(money) ?? noMoneyText(shipment)}
        >
          {(money.holderName || money.since) && (
            <p>
              {[money.holderName, money.since && `منذ ${formatMoment(money.since)}`]
                .filter(Boolean)
                .join("، ")}
            </p>
          )}
          <MoneyPapers shipment={shipment} />
        </Answer>
      </dl>
      <WhatHappened shipment={shipment} isWaiting={turn !== null} />
    </section>
  );
}

function noMoneyText({ money, feePaid }: Shipment): string {
  if (money.due) return "سُلّمت بلا نقد";
  return feePaid === null ? "لا مال لها" : "قُبضت أجرة توصيلها وحدها";
}

function Answer({
  icon,
  tone = "brand",
  question,
  answer,
  children,
}: {
  icon: LucideIcon;
  tone?: TileTone;
  question: string;
  answer: string;
  children?: ReactNode;
}) {
  return (
    <div className="flex min-w-0 gap-3.5">
      <IconTile icon={icon} tone={tone} />
      <div className="min-w-0 flex-1">
        <dt className="text-sm text-muted">{question}</dt>
        <dd>
          <b className="block text-lg/snug font-bold wrap-anywhere">{answer}</b>
          {children && <div className="mt-1 text-sm">{children}</div>}
        </dd>
      </div>
    </div>
  );
}

/** «الفرع، يستلم الرحلة»: من عليه الدور هو الجواب، وما يفعله تحته */
function splitTurn(turn: string | null): [string | undefined, string | undefined] {
  if (turn === null) return [undefined, undefined];
  const at = turn.indexOf("، ");
  return at < 0 ? [turn, undefined] : [turn.slice(0, at), turn.slice(at + 2)];
}

/** عند من، ومعه الفرع. أو رقمها عند الشركة التي أخذتها */
function placeOf(s: Shipment): string {
  if (s.holderType === "carrier" && s.carrier) {
    const { name, number } = s.carrier;
    return number ? `عند شركة ${name}، رقمها عندها ${number}` : `عند شركة ${name}`;
  }
  const holder = holderText(s);
  return holder.includes(s.currentBranchName) ? holder : `${holder}، ${s.currentBranchName}`;
}

/** ما سيحدث وحده إذا لم يسبقه أحد */
const AFTER = {
  none: "",
  retry: "تُعاد وحدها",
  return: "يتأكد راجعها وحده",
} as const;

function progressOf(s: Shipment): string {
  if (s.failureReason) {
    const next = s.automatic && `${AFTER[s.automatic.action]} ${formatMoment(s.automatic.dueAt)}`;
    return [`آخر محاولة: ${reasonShown(s)}`, next].filter(Boolean).join(". ");
  }
  if (s.postponedTo) {
    return [`مؤجلة إلى ${formatDate(s.postponedTo)}`, s.reasonText].filter(Boolean).join("، ");
  }
  if (s.direction === "return" && s.status !== "returned") return "راجعة إلى التاجر";
  if (s.attempts > 0) return `محاولات التوصيل: ${formatNumber(s.attempts)}`;
  // الجديدة جديدة منذ أُنشئت، فلا يُكتب الوقت مرتين
  return s.status === "new" ? "" : `أُنشئت ${formatMoment(s.createdAt)}`;
}

const isDelivered = ({ status }: Shipment) => DELIVERED_STATUSES.some((one) => one === status);

function lookOf(s: Shipment): { icon: LucideIcon; tone?: TileTone } {
  if (isDelivered(s)) return { icon: CircleCheck };
  if (s.status === "lost") return { icon: PackageX, tone: "bad" };
  if (s.status === "cancelled") return { icon: CircleX, tone: "bad" };
  if (s.direction === "return") return { icon: Undo2 };
  return { icon: turnIsMoving(s) ? Truck : Package };
}
const turnIsMoving = ({ status }: Shipment) =>
  status === "in_transit" || status === "out_for_delivery";
