/** أين صفحات بوابة التاجر في app. لا يصل إليها أحد بهذا المسار، بل باسم البوابة */
const PORTAL = "/portal";
/** لا صفحة به، فيخرج «صفحة غير موجودة» */
const NOWHERE = "/not-here";

/**
 * الصفحة التي يفتحها هذا العنوان. اسم البوابة لا يفتح إلا صفحاتها، وغيره لا يفتحها أبداً،
 * فلا تظهر شاشة موظف لتاجر ولا العكس ولو كُتب رابطها باليد. وبلا PORTAL_ORIGIN لا بوابة.
 */
export function pathFor(
  host: string | null,
  pathname: string,
  portalOrigin: string | undefined,
): string {
  const isPortal = Boolean(portalOrigin) && new URL(portalOrigin ?? "").host === host;
  if (isPortal) return pathname === "/" ? PORTAL : `${PORTAL}${pathname}`;
  const isHers = pathname === PORTAL || pathname.startsWith(`${PORTAL}/`);
  return isHers ? NOWHERE : pathname;
}
