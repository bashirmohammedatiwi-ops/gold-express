/**
 * «خريطة العمل»: أين تقف كل شحنة لم تنته، وعلى من الدور في تحريكها. كل شحنة في مرحلة واحدة.
 * أدق من حالتها: «في المخزن» قد تنتظر رحلة، أو مندوباً، أو اتصالاً بالزبون. ومن الدور عليه كما
 * في turnOf للشحنة الواحدة.
 */
interface Stage {
  label: string;
  /** من، ثم ما يفعله */
  turn: string;
  lane: StageLane;
}
export const STAGE_LANES = { forward: "إلى الزبون", return: "راجعة إلى التاجر" } as const;
export type StageLane = keyof typeof STAGE_LANES;

const ALL = {
  fresh: {
    label: "عند التاجر",
    turn: "مندوب الاستلام، يأخذها من التاجر",
    lane: "forward",
  },
  pickedUp: {
    label: "مع مندوب الاستلام",
    turn: "مندوب الاستلام، يسلّمها إلى المخزن",
    lane: "forward",
  },
  unplaced: { label: "بلا منطقة", turn: "فرع التاجر، يحدد منطقتها", lane: "forward" },
  sending: {
    label: "تنتظر النقل",
    turn: "المخزن الذي هي فيه، يرسلها إلى فرع التوصيل",
    lane: "forward",
  },
  travelling: { label: "بين الفروع", turn: "فرع الوصول، يستلم الرحلة", lane: "forward" },
  ready: {
    label: "تنتظر مندوباً",
    turn: "مخزن فرع التوصيل، يخرجها مع مندوب",
    lane: "forward",
  },
  out: { label: "مع المندوب", turn: "المندوب، يسلّمها إلى الزبون", lane: "forward" },
  carrier: { label: "مع شركة التوصيل", turn: "شركة التوصيل", lane: "forward" },
  failed: {
    label: "تعذّر تسليمها أو أُجلت",
    turn: "المتابعة، تتفق مع الزبون على موعد",
    lane: "forward",
  },
  returnSending: {
    label: "راجعة تنتظر النقل",
    turn: "المخزن الذي هي فيه، يرسلها إلى فرع التاجر",
    lane: "return",
  },
  returnTravelling: {
    label: "راجعة بين الفروع",
    turn: "فرع الوصول، يستلم الرحلة",
    lane: "return",
  },
  returnReady: {
    label: "راجعة تنتظر التاجر",
    turn: "فرع التاجر، يعيدها إليه",
    lane: "return",
  },
  returnOut: { label: "راجعة مع المندوب", turn: "المندوب، يعيدها إلى التاجر", lane: "return" },
} as const satisfies Record<string, Stage>;
export type WorkStage = keyof typeof ALL;
export const WORK_STAGES: Record<WorkStage, Stage> = ALL;
export const WORK_STAGE_CODES = Object.keys(ALL) as [WorkStage, ...WorkStage[]];
