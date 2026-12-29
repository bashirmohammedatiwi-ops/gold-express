import type { NextConfig } from "next";

/** في التطوير والاختبار فقط. على الخادم الحقيقي يوزع Caddy الطلبات، راجع deploy/production/Caddyfile */
const apiUrl = process.env.API_URL;

const config: NextConfig = {
  transpilePackages: ["@dahab/shared"],
  // الشاشات لا تفحص، فلا يُحمَّل ما يفحص. راجع src/lib/no-zod.ts
  turbopack: { resolveAlias: { zod: { browser: "./src/lib/no-zod.ts" } } },
  poweredByHeader: false,
  devIndicators: false,
  // وإلا كتب `pnpm dev` ملف AGENTS.md في المستودع من نفسه
  agentRules: false,
  // الواجهة والسيرفر على عنوان واحد، فتبقى جلسة الدخول محصورة به
  rewrites: async () =>
    apiUrl
      ? ["api", "v1"].map((path) => ({
          source: `/${path}/:path*`,
          destination: `${apiUrl}/${path}/:path*`,
        }))
      : [],
  headers: async () => [
    {
      source: "/:path*",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "same-origin" },
        // صفحة غيرنا لا تضع صفحاتنا داخلها وتخدع من يضغط
        { key: "X-Frame-Options", value: "DENY" },
      ],
    },
  ],
};

export default config;
