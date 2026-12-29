/** أين صفحات كل بوابة في app. لا يصل إليها أحد بهذا المسار، بل باسم بوابتها */
const PLACES = { PORTAL_ORIGIN: "/portal", CARRIERS_ORIGIN: "/carrier-portal" } as const;
type Portal = keyof typeof PLACES;
const PORTALS = Object.keys(PLACES) as Portal[];
/** لا صفحة به، فيخرج «صفحة غير موجودة» */
const NOWHERE = "/not-here";

const isAt = (pathname: string, place: string) =>
  pathname === place || pathname.startsWith(`${place}/`);

/**
 * الصفحة التي يفتحها هذا العنوان. اسم البوابة لا يفتح إلا صفحاتها، وغيره لا يفتحها أبداً،
 * فلا تظهر شاشة موظف لتاجر أو لشركة توصيل ولا العكس ولو كُتب رابطها باليد. وبلا عنوانها لا بوابة.
 */
export function pathFor(
  host: string | null,
  pathname: string,
  origins: Partial<Record<Portal, string | undefined>>,
): string {
  const portal = PORTALS.find((name) => {
    const origin = origins[name];
    return origin && new URL(origin).host === host?.toLowerCase();
  });
  if (portal) return pathname === "/" ? PLACES[portal] : `${PLACES[portal]}${pathname}`;
  return PORTALS.some((name) => isAt(pathname, PLACES[name])) ? NOWHERE : pathname;
}
