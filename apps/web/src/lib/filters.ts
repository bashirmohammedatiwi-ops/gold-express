import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { queryString } from "./api";

/** الفلاتر في العنوان، فيبقى الرابط صالحاً للمشاركة وللرجوع إليه */
export function useFilters<K extends string>(...keys: K[]) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const filters = Object.fromEntries(keys.map((key) => [key, params.get(key) ?? ""])) as Record<
    K,
    string
  >;
  const setFilters = (change: Partial<Record<K, string>>) =>
    router.replace(`${pathname}${queryString({ ...filters, ...change })}`, { scroll: false });
  return [filters, setFilters] as const;
}

/** نص يتغير مع الكتابة، ونسخة منه تصل بعد التوقف حتى لا نرسل طلباً لكل حرف. initial ما جاء في الرابط */
export function useSearchText(initial = "") {
  const [text, setText] = useState(initial);
  const [settled, setSettled] = useState(initial);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(text.trim()), 250);
    return () => clearTimeout(timer);
  }, [text]);
  return { text, setText, settled };
}
