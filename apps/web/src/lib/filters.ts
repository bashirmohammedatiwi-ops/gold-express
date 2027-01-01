import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState, useTransition } from "react";
import { queryString } from "./api";
import { rememberList } from "./last-list";

/** الفلاتر في العنوان، فيبقى الرابط صالحاً للمشاركة وللرجوع إليه */
export function useFilters<K extends string>(...keys: K[]) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const filters = Object.fromEntries(keys.map((key) => [key, params.get(key) ?? ""])) as Record<
    K,
    string
  >;
  const query = params.toString();
  useEffect(() => rememberList(pathname, query), [pathname, query]);
  // قد يتغيّر حقلان قبل وصول العنوان الأول. نجمعهما في هذه الشاشة وحدها،
  // ونعود إلى قيم الرابط عند اكتمال الانتقال أو الرجوع من سجل المتصفح.
  const [switching, startTransition] = useTransition();
  const latest = useRef({ pathname, filters });
  useLayoutEffect(() => {
    if (!switching || latest.current.pathname !== pathname) latest.current = { pathname, filters };
  }, [switching, pathname, filters]);
  const setFilters = (change: Partial<Record<K, string>>) => {
    const next = { ...latest.current.filters, ...change };
    latest.current = { pathname, filters: next };
    startTransition(() => router.replace(`${pathname}${queryString(next)}`, { scroll: false }));
  };
  return [filters, setFilters, switching] as const;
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

/** بحث قائمة يُفتح منها ملف: يُكتب في الرابط بعد التوقف عن الكتابة، فيجده من رجع كما كتبه */
export function useListSearch(asked: string, save: (q: string) => void) {
  const search = useSearchText(asked);
  const written = useRef(asked);
  useEffect(() => {
    if (written.current === search.settled) return;
    written.current = search.settled;
    save(search.settled);
  });
  return search;
}
