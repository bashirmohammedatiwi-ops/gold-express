/** اسم يعرف به صاحبه جهازه، مما يرسله متصفحه أو تطبيقنا */
export function describeDevice(userAgent: string | null): string {
  if (!userAgent) return "هاتف غير معروف";
  const app = userAgent.match(/^DahabExpress\/\S+ \((\w+)\)/)?.[1];
  if (app) return app === "iOS" ? "هاتف آيفون" : "هاتف أندرويد";
  const system =
    [
      [/iPhone|iPad/, "آيفون"],
      [/Android/, "أندرويد"],
      [/Mac OS/, "Mac"],
      [/Windows/, "Windows"],
      [/Linux/, "Linux"],
    ].find(([pattern]) => (pattern as RegExp).test(userAgent))?.[1] ?? "جهاز آخر";
  const browser =
    [
      [/Edg\//, "Edge"],
      [/Firefox\//, "Firefox"],
      [/Chrome\//, "Chrome"],
      [/Safari\//, "Safari"],
    ].find(([pattern]) => (pattern as RegExp).test(userAgent))?.[1] ?? "متصفح";
  return `${browser} على ${system}`;
}
