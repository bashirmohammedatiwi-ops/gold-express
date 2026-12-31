import { type NextRequest, NextResponse } from "next/server";
import { pathFor } from "@/lib/hosts";

/** لا يعمل في الصفحة إلا سكربت يحمل رمز هذا الطلب، فلا ينفع حقن سكربت في اسم أو ملاحظة */
function contentPolicy(nonce: string): string {
  const forDevelopment = process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : "";
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}'${forDevelopment}`,
    // مكونات النوافذ تكتب قياساتها في style
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}

/**
 * الكاميرا لمن يمسح: لوحتنا والبوابتان. وما يفتحه أي أحد برابط لا يطلبها، وصفحة المتابعة تسأل الزبون
 * عن موقعه وحده. السياسة تبقى لما يُفتح بعدها في الصفحة نفسها، فلا تُقصر على شاشة المسح.
 */
function devicePolicy(pathname: string): string {
  const isTracking = pathname.startsWith("/t/");
  const mayScan = !isTracking && !pathname.startsWith("/developers");
  return [
    `camera=(${mayScan ? "self" : ""})`,
    `geolocation=(${isTracking ? "self" : ""})`,
    "microphone=()",
  ].join(", ");
}

export function proxy(request: NextRequest) {
  const policy = contentPolicy(Buffer.from(crypto.randomUUID()).toString("base64"));
  // Next يقرأ الرمز من هنا ويضعه على سكربتاته
  const headers = new Headers(request.headers);
  headers.set("Content-Security-Policy", policy);

  // تطبيق واحد بثلاثة أسماء: صفحات كل بوابة على اسمها وحده، وصفحات الموظفين على غيرهما
  const url = request.nextUrl.clone();
  const { PORTAL_ORIGIN, CARRIERS_ORIGIN } = process.env;
  url.pathname = pathFor(request.headers.get("host"), url.pathname, {
    ...{ PORTAL_ORIGIN, CARRIERS_ORIGIN },
  });
  const response = NextResponse.rewrite(url, { request: { headers } });
  response.headers.set("Content-Security-Policy", policy);
  response.headers.set("Permissions-Policy", devicePolicy(url.pathname));
  return response;
}

/**
 * كل صفحة تمر من هنا، ولو انتهى رابطها بما يشبه اسم ملف مثل /shipments/1.x، وإلا فُتحت بلا الحماية
 * التي فوق. ملفاتنا الثابتة كلها في أول العنوان: /diamond.svg
 */
export const config = {
  matcher: "/((?!api/|v1/|_next/static|_next/image|[\\w-]+\\.\\w+$).*)",
};
