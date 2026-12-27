/** الخطوات الخمس قبل أن تعمل الشركة، وأين نحن منها */
import { CARRIER_LINKS, type CarrierFile, type CarrierLink } from "@dahab/shared";
import type { LineStep } from "@/components/steps-line";

export const LINK_OPTIONS = (Object.keys(CARRIER_LINKS) as CarrierLink[]).map((value) => ({
  value,
  ...CARRIER_LINKS[value],
}));

/** null قبل أن تُحفظ */
export function setupSteps(carrier: Pick<CarrierFile, "needs" | "state"> | null): LineStep[] {
  const lacks = (...needs: CarrierFile["needs"]) =>
    carrier === null || needs.some((need) => carrier.needs.includes(need));
  const steps = [
    { label: "بياناتها", isDone: carrier !== null },
    { label: "أسعارها", isDone: !lacks("prices") },
    { label: "حد دينها", isDone: !lacks("ceiling") },
    { label: "ربطها", isDone: !lacks("link", "statuses") },
    { label: "تعمل", isDone: carrier?.state === "working" || carrier?.state === "full" },
  ];
  const now = steps.findIndex(({ isDone }) => !isDone);
  return steps.map(({ label, isDone }, index) => ({
    label,
    state: isDone ? "done" : index === now ? "now" : "next",
  }));
}
