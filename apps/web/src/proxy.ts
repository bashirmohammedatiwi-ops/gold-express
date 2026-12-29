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

export function proxy(request: NextRequest) {
  const policy = contentPolicy(Buffer.from(crypto.randomUUID()).toString("base64"));
  // Next يقرأ الرمز من هنا ويضعه على سكربتاته
  const headers = new Headers(request.headers);
  headers.set("Content-Security-Policy", policy);

  // تطبيق واحد باسمين: صفحات التاجر على اسم البوابة وحده، وصفحات الموظفين على غيره
  const url = request.nextUrl.clone();
  url.pathname = pathFor(request.headers.get("host"), url.pathname, process.env.PORTAL_ORIGIN);
  const response = NextResponse.rewrite(url, { request: { headers } });
  response.headers.set("Content-Security-Policy", policy);
  return response;
}

export const config = { matcher: "/((?!api/|v1/|_next/static|_next/image|.*\\.\\w+$).*)" };
