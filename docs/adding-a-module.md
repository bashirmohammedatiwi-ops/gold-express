# كيف أضيف قسماً

القسم الجديد يُضاف ولا يعدّل غيره. المثال هنا قسم اسمه `ratings`. نسخة عاملة صغيرة منه في `apps/api/test/extending.test.ts`.

## 1. ما يتفق عليه السيرفر والواجهة

في `packages/shared/src/contracts/ratings.ts` شكل الطلبات والأجوبة بـ Zod، وسطر في `src/index.ts`. إذا احتاج القسم فعلاً جديداً فأضف صلاحيته إلى `PERMISSIONS` و`PERMISSION_LABELS` في `access.ts`، وإلى من يبدأ بها في `default-roles.ts`.

## 2. الجداول

1. ملف في `apps/api/src/db/schema/`، وسطر في `schema/index.ts`.
2. `pnpm --filter @dahab/api db:generate --name ratings` يولّد الترحيل.
3. ترحيل يدوي بعده: `pnpm --filter @dahab/api exec drizzle-kit generate --custom --name ratings_access`، وفيه لكل جدول:
   - `enable row level security`
   - سياسة قراءة وسياسة كتابة. انسخ شكل سياسات `stores` في `0001_access.sql`، والدوال `app_scope()` و`app_can()` جاهزة.
   - `grant` بأقل ما يكفي لحساب `dahab_app`. ما لا يُعدّل لا يأخذ `update`.
4. شرط النطاق نفسه في السيرفر: `inBranches(actor, ratings.branchId)` يكفي لجدول فيه عمود فرع.

الترحيل المنشور لا يُعدّل، بل يأتي بعده غيره.

## 3. القسم

مجلد `apps/api/src/modules/ratings/`:

- `ratings.service.ts`: العمل نفسه، وكل دالة تبدأ بـ `this.#db.asActor(actor, ...)`. كل تعديل يكتب `writeAudit` باسم فعل جديد في `audit-actions.ts`.
- `ratings.routes.ts`: يصدّر `ratingsModule`، وكل مسار فيه `allow(...)` وشكل الجسم والجواب.
- `ratings.exports.ts`: ملفا Excel وPDF لكل قائمة وصفحة فيه، بـ `exporter.route(...)`. يصف الأعمدة مرة واحدة ويقرأ بخدمة الشاشة نفسها. الاختبار `test/exports.test.ts` يفشل إذا بقي مسار قراءة بلا ملف. قائمة فيها بيانات زبائن تأخذ `kind: "customers"` فتدخل حد اليوم، والمستند الرسمي `kind: "document"` مع `stamp`.
- `ratings.test.ts`: يمر من HTTP، ويجرب من لا يحق له.

ثم سطر في `modules/index.ts`. مع `optional` يبدأ مطفأً، وتشغّله الإدارة لفرع واحد للتجربة.

يهمه ما يحدث للشحنات؟ يستمع بـ `events.onShipment(...)`، ولا يُعدّل قسم الشحنات. المستمع يعمل داخل معاملة العملية، فيبقى قصيراً.

## 4. الشاشات

- الصفحة في `apps/web/src/app/(app)/ratings/page.tsx`، وقطعها في `features/ratings/`.
- طلباتها في `lib/queries.ts`، وسطر في `lib/nav.ts` ليظهر القسم لمن يملك صلاحيته، وشاشاته في `lib/nav-tabs.ts`: كل شاشة سطر، ومنه تظهر تحت قسمها وفي شريط الهاتف وفي فهرس Ctrl+K. اسمها هناك هو `title` في `Page` حرفاً بحرف.
- فقرة في `features/help/screens.ts`: ثلاثة أسطر ومثال واحد. وكلمة جديدة تعني سطراً في [`words.md`](words.md).
- الألوان من أسماء `globals.css` فقط، واللبنات من `components/ui`.
- أضف الصفحة إلى `e2e/layout.spec.ts`، فيفحصها نهاراً وليلاً وعلى هاتف بعرض 360.

## قبل الإرسال

`pnpm lint && pnpm unused && pnpm typecheck && pnpm test && pnpm test:e2e`
