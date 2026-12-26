"use client";

import type { GuideLanguage } from "@dahab/shared";
import { useState } from "react";
import { CopyButton, Toggle } from "@/components/ui";

const COPY_LABELS = {
  ar: undefined,
  en: { idle: "Copy", copied: "Copied", failed: "Copy it by hand" },
};

/** المثال نفسه بكل لغة، ويُنسخ كما هو */
export function CodeExamples({
  examples,
  language,
}: {
  examples: { label: string; code: string }[];
  language: GuideLanguage;
}) {
  const [chosen, setChosen] = useState(0);
  const code = examples[chosen]?.code ?? "";
  return (
    <div className="flex flex-col gap-3 px-5">
      <div className="flex flex-wrap items-center gap-2">
        {examples.map(({ label }, index) => (
          <Toggle key={label} pressed={index === chosen} onChange={() => setChosen(index)}>
            {label}
          </Toggle>
        ))}
        <span className="flex-1" />
        <CopyButton key={chosen} text={code} labels={COPY_LABELS[language]} />
      </div>
      <pre
        dir="ltr"
        // biome-ignore lint/a11y/noNoninteractiveTabindex: يُسحب بلوحة المفاتيح إذا كان أعرض من الشاشة
        tabIndex={0}
        className="overflow-x-auto rounded-control bg-field p-4 font-mono text-xs leading-relaxed"
      >
        {code}
      </pre>
    </div>
  );
}
