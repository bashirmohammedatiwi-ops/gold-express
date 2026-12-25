/** شعار مؤقت من تصميمنا، يُستبدل بشعار الشركة عند استلامه */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
      <rect width="40" height="40" rx="10" fill="var(--color-gold)" />
      <path
        d="M30 12 20 7 10 12v13l10 7 10-7V12Zm-10 5L10 12m10 5 10-5m-10 5v15"
        fill="none"
        stroke="var(--color-ink)"
        strokeWidth="2.4"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function Brand() {
  return (
    <span className="flex items-center gap-3">
      <BrandMark className="size-9" />
      <span className="text-lg font-bold">ذهب اكسبرس</span>
    </span>
  );
}
