import clsx from "clsx";

/**
 * اسم الشركة نصاً، مؤقتاً. عند وصول الشعار يُستبدل الملفان في public ولا يتغير شيء آخر.
 * onBrand للخلفية اللازوردية.
 */
export function Brand({ onBrand = false, className }: { onBrand?: boolean; className?: string }) {
  return (
    // biome-ignore lint/performance/noImgElement: ملف SVG صغير لا يحتاج تحسين الصور
    <img
      src={onBrand ? "/wordmark-white.svg" : "/wordmark.svg"}
      alt="ذهب اكسبرس"
      className={clsx("h-8 w-auto self-start", className)}
    />
  );
}
