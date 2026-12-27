/**
 * «عندي مشكلة» في تطبيق التاجر: ما يُبلَّغ عنه، ومن يبلّغ، وإلى أي موضوع أو قضية يصل عندنا.
 * مشكلة جديدة سطر هنا وحده.
 */
import type { MemberPower, Membership } from "./merchant-team.ts";
import { memberCan } from "./merchant-team.ts";
import type { CaseKind } from "./problems.ts";
import type { Status } from "./shipment.ts";
import type { TicketPriority, TicketTopic } from "./tickets.ts";

interface OwnProblem {
  label: string;
  topic: TicketTopic;
  /** تكفي واحدة منها */
  powers: readonly [MemberPower, ...MemberPower[]];
  /** الشكوى قد تخص شحنة وقد لا تخصها. ومن يسأل عن سطر في حسابه قد لا يرى شحنته */
  about: "shipment" | "line" | "payout" | "person" | "anything";
  /** لا يُفهم الطلب بلا شرح */
  needsText?: true;
  priority?: TicketPriority;
  /** مطالبة: تُفتح قضيتها في اللحظة نفسها. نوعها حسب اتجاه الشحنة */
  claims?: { onTheWay: CaseKind; comingBack: CaseKind };
  /** لا تُقبل بلا صور، وهذا أقلها */
  photos?: { atLeast: number; label: string };
}
const BOX_AND_PIECE = { atLeast: 2, label: "صورة العلبة، وصورة القطعة" };

export const OWN_PROBLEMS = {
  // الضياع الفعلي يعلنه النظام بعد مدة البحث، ويُنشئ تعويضه بلا طلب
  late: {
    label: "ضاعت أو تأخرت",
    topic: "where_is",
    powers: ["tickets.open", "claims.open"],
    about: "shipment",
    priority: "high",
  },
  damaged: {
    label: "وصلت تالفة",
    topic: "damaged",
    powers: ["claims.open"],
    about: "shipment",
    claims: { onTheWay: "damaged_at_door", comingBack: "return_damaged" },
    photos: BOX_AND_PIECE,
  },
  missing_piece: {
    label: "قطعة ناقصة",
    topic: "damaged",
    powers: ["claims.open"],
    about: "shipment",
    claims: { onTheWay: "damaged_at_door", comingBack: "return_damaged" },
    photos: BOX_AND_PIECE,
  },
  wrong_goods: {
    label: "ليست بضاعتي",
    topic: "damaged",
    powers: ["claims.open"],
    about: "shipment",
    claims: { onTheWay: "wrong_content", comingBack: "return_damaged" },
    photos: { atLeast: 1, label: "صورة ما وصلك" },
  },
  wrong_line: {
    label: "مبلغ الشحنة غير صحيح",
    topic: "money",
    powers: ["money.use"],
    about: "line",
    needsText: true,
  },
  payout: {
    label: "سؤال عن كشف",
    topic: "payout",
    powers: ["money.use"],
    about: "payout",
    needsText: true,
  },
  person: {
    label: "شكوى على شخص",
    topic: "complaint",
    powers: ["tickets.open"],
    about: "person",
    needsText: true,
  },
  /** طلب تغيير أو سؤال يكتبه بكلامه، وفيه يكمل من لم يرد عليه المساعد */
  other: {
    label: "طلب آخر",
    topic: "other",
    powers: ["changes.request", "tickets.open", "money.use"],
    about: "anything",
    needsText: true,
  },
} as const satisfies Record<string, OwnProblem>;
export type OwnProblemKind = keyof typeof OWN_PROBLEMS;
export const OWN_PROBLEM_KINDS = Object.keys(OWN_PROBLEMS) as [OwnProblemKind, ...OwnProblemKind[]];
export const ownProblemOf = (kind: OwnProblemKind): OwnProblem => OWN_PROBLEMS[kind];

export const mayReport = (member: Pick<Membership, "job" | "powers">, kind: OwnProblemKind) =>
  ownProblemOf(kind).powers.some((power) => memberCan(member, power));

/** من يبلّغ عن شحنة من ملفها */
export const mayReportShipment = (member: Pick<Membership, "job" | "powers">): boolean =>
  OWN_PROBLEM_KINDS.some(
    (kind) => ownProblemOf(kind).about === "shipment" && mayReport(member, kind),
  );

/** لم نستلمها بعد، فلا شيء عندنا نُسأل عنه */
export const isWithUs = (status: Status): boolean => status !== "new" && status !== "cancelled";

/** ما فيه مال لا يظهر إلا لمن له صلاحيته */
export const MONEY_TOPICS = [
  "payout",
  "statement",
  "money",
] as const satisfies readonly TicketTopic[];
/** لصاحب الحساب ومن كتبها وحدهما */
export const PERSONAL_TOPICS = [
  "complaint",
  "danger",
  "account",
] as const satisfies readonly TicketTopic[];

/** بلاغات الموظف الواحد خلال 24 ساعة. أبعد من عمل يوم، ويكفي ليمنع إغراق الدعم */
export const REPORTS_PER_DAY = 20;

/** بعد هذه المدة يُنظر في المطالبة في الإدارة، ولا تُرفض وحدها */
export const CLAIM_DAYS = 30;
export const RETURN_CLAIM_HOURS = 48;
export const isLateClaim = (status: Status, changedAt: Date, now: Date): boolean => {
  const hours = (now.getTime() - changedAt.getTime()) / 3_600_000;
  return hours > (status === "returned" ? RETURN_CLAIM_HOURS : CLAIM_DAYS * 24);
};
