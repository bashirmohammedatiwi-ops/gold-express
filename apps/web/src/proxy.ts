import { type NextRequest, NextResponse } from "next/server";

/** لا يعمل في الصفحة إلا سكربت يحمل رمز هذا الطلب، فلا ينفع حقن سكربت في اسم أو ملاحظة */
export function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const forDevelopment = process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : "";
  const policy = [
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

  // Next يقرأ الرمز من هنا ويضعه على سكربتاته
  const headers = new Headers(request.headers);
  headers.set("Content-Security-Policy", policy);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("Content-Security-Policy", policy);
  return response;
}

export const config = { matcher: "/((?!api/|v1/|_next/static|_next/image|.*\\.\\w+$).*)" };
