import type { NextConfig } from "next";

const apiUrl = process.env.API_URL ?? "http://127.0.0.1:4000";

const config: NextConfig = {
  transpilePackages: ["@dahab/shared"],
  poweredByHeader: false,
  devIndicators: false,
  // الواجهة والسيرفر على عنوان واحد، فتبقى جلسة الدخول محصورة به
  rewrites: async () => [{ source: "/api/:path*", destination: `${apiUrl}/api/:path*` }],
  headers: async () => [
    {
      source: "/:path*",
      headers: [
        { key: "X-Frame-Options", value: "DENY" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "same-origin" },
      ],
    },
  ],
};

export default config;
