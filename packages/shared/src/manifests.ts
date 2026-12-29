/** كيف تنتهي الشحنة في كشف توزيع. ما لم ينته ما زال مع المندوب */
export const MANIFEST_ENDING_LABELS = {
  delivered: "سُلّمت",
  returned: "رجعت إلى المخزن",
  moved: "نُقلت إلى مندوب آخر",
  lost: "فُقدت أو تلفت",
} as const;
export type ManifestEnding = keyof typeof MANIFEST_ENDING_LABELS;
export const MANIFEST_ENDINGS = Object.keys(MANIFEST_ENDING_LABELS) as [
  ManifestEnding,
  ...ManifestEnding[],
];
export const STILL_WITH_HIM = "ما زالت معه";
