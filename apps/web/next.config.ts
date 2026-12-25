import type { NextConfig } from "next";

/** في التطوير والاختبار فقط. على الخادم الحقيقي يوزع Caddy الطلبات، راجع deploy/Caddyfile */
const apiUrl = process.env.API_URL;

const config: NextConfig = {
  transpilePackages: ["@dahab/shared"],
  poweredByHeader: false,
  devIndicators: false,
  // الواجهة والسيرفر على عنوان واحد، فتبقى جلسة الدخول محصورة به
  rewrites: async () =>
    apiUrl ? [{ source: "/api/:path*", destination: `${apiUrl}/api/:path*` }] : [],
  headers: async () => [
    {
      source: "/:path*",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "same-origin" },
      ],
    },
  ],
};

export default config;
