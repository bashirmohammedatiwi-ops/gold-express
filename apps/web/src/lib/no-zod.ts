/**
 * مكان zod في المتصفح، راجع next.config.ts. السيرفر وحده يفحص ما يصله، والشاشات تأخذ من
 * ‎@dahab/shared‎ الأسماء والأنواع لا الفحص. وبلا هذا تحمّل كل صفحة 35 كيلوبايت لا تعمل بها شيئاً.
 */
const CHECKS = ["parse", "safeParse", "parseAsync", "safeParseAsync"];

/** يقبل كل ما يُبنى به وصف، ولا يصف شيئاً. ومن يفحص به يعرف فوراً أنه في غير مكانه */
const nothing: unknown = new Proxy(() => nothing, {
  get(_, name) {
    if (CHECKS.includes(String(name))) throw new Error("zod is not in the browser");
    return nothing;
  },
});

export const z = nothing;
