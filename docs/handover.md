# تسليم النظام لفريق جديد · Handover

لمن يستلم النظام ولم يره من قبل. اقرأ هذه الصفحة أولاً، ثم اتبعها سطراً سطراً: بعد ساعة يعمل النظام على جهازك وتعرف أين كل شيء. ما في القسم الثاني نُفّذ يوم 2026-12-29 على نسخة جديدة وقاعدة فارغة: شركة من لا شيء، بفرعها الأول وسعره وتاجره وشحنته، ثم فُتحت شاشاتها الثمانون. والقاعدة كانت PostgreSQL 18 مثبتاً على الجهاز، لا من Docker.

_In English: this page takes a new team from an empty machine to a running system, then to its first change, release and restore. Names in the code, the database and commit messages are English. Comments, documents and screens are Arabic, because the people who use and own the system read Arabic._

## 1. ما هو النظام · What it is

شركة توصيل في العراق: تأخذ الطرد من التاجر، وتوصله إلى الزبون، وتقبض ثمنه، ثم تدفعه للتاجر. النظام يعرف في كل لحظة عند من الطرد، وعند من النقد.

_A delivery company with 18 branches. Merchants hand over parcels, couriers deliver them and collect cash, branches count the cash, and merchants are paid. Every parcel and every dinar has one holder at any moment._

| الباب · Door                         | من يدخله                                            | أين كوده                                     |
| ------------------------------------ | --------------------------------------------------- | -------------------------------------------- |
| لوحة التحكم · Staff panel            | موظفو الشركة، ولكل دور شاشاته                       | `apps/web/src/app/(app)`، والمسح في `(scan)` |
| بوابة التاجر · Merchant portal       | صاحب الحساب وفريقه، والشريك                         | `apps/web/src/app/portal`                    |
| بوابة شركات التوصيل · Carrier portal | شركة نسلّمها محافظات لا نصلها                         | `apps/web/src/app/carrier-portal`            |
| صفحة التتبع · Tracking page          | الزبون، برابط من رسالته وبلا دخول                    | `apps/web/src/app/t`                         |
| الربط · Public API                   | نظام التاجر أو متجره، وصفحة المبرمجين `/developers` | `apps/api/src/modules/public-api`            |
| تطبيقا الهاتف · Phone apps (Flutter) | المندوب، والتاجر                                    | `mobile/courier` و`mobile/merchant`          |

من يعمل على كل باب، وما يومه، وأي اختبار يمشيه: [people.md](people.md).

## 2. الصباح الأول · First morning

تحتاج Node.js 26 وpnpm 12 وDocker. تطبيقا الهاتف يحتاجان Flutter 3.50، ولا تحتاجهما اليوم.

```bash
git clone <عنوان المستودع> dahab && cd dahab
pnpm install
docker compose up -d                      # PostgreSQL 18
cp apps/api/.env.example apps/api/.env
echo "SECRETS_KEY=$(openssl rand -base64 32)" >> apps/api/.env    # آخر سطر يغلب الفارغ فوقه
pnpm db:migrate
pnpm db:seed                              # بيانات وهمية: 18 فرعاً و6000 شحنة، نحو دقيقة
pnpm dev                                  # http://localhost:3000
```

**تأكد أنه يعمل · Check it works:**

1. افتح `http://localhost:3000` وادخل بالرقم `07700000009` والكلمة `dahab-demo-2026`: مشرف فرع النجف، ولا يحتاج تطبيق مصادقة. الرئيسية فيها خطوات يوم الفرع.
2. اضغط «يومك الأول» في رئيسيته، ثم «شرح الشاشة» في أي شاشة. هذا دليل المستعمل كله، وهو داخل النظام.
3. افتح `http://portal.localhost:3000` وادخل بالرقم `07700000021`: مدير متجر عند تاجر. رمز الجهاز الجديد لا يُرسل على جهازك، بل يُكتب في سجل السيرفر أمامك.
4. باقي الحسابات في [README.md](../README.md). الأدوار الإدارية والمالية تطلب ربط تطبيق مصادقة أول مرة.

**بلا بيانات وهمية · An empty company:** اترك `db:seed`، وأنشئ أول مدير، ويُطبع له كلمة مؤقتة مرة واحدة:

```bash
pnpm --filter @dahab/api admin:create "الاسم الكامل" 07701234567
```

ثم يضيف هو الفروع والموظفين من الشاشات، والمناطق والأسعار من شاشتيهما أو من ملف بزر «من Excel».

**الفحوص · Checks:** قبل أول تغيير شغّلها كلها مرة، لتعرف كيف يبدو النجاح.

| الأمر                             | ما يفحصه                                      | كم يأخذ  |
| -------------------------------- | --------------------------------------------- | -------- |
| `pnpm lint`                      | التنسيق والأخطاء الشائعة                       | ثوانٍ     |
| `pnpm unused`                    | لا ملف ولا تصدير ولا مكتبة بلا استعمال            | ثوانٍ     |
| `pnpm typecheck`                 | الأنواع في كل الحزم                            | دقيقة    |
| `pnpm test`                      | قواعد العمل، بطلبات HTTP على قاعدة حقيقية     | ربع ساعة |
| `pnpm test:e2e`                  | أيام الناس في متصفح حقيقي                     | نصف ساعة |
| `pnpm --filter @dahab/api sweep` | أمان كل مسار: بلا دخول، وبلا صلاحية، ومن فرع آخر | 3 دقائق  |

قبل أول `test:e2e`: `pnpm --filter @dahab/web exec playwright install chromium-headless-shell`. وGitHub يشغلها كلها مع كل تغيير، في `.github/workflows/ci.yml`.

لتشغيل اختبار واحد: `pnpm --filter @dahab/api exec vitest run src/modules/cash/cash.test.ts`.

## 3. كيف بُني · How it is built

سيرفر واحد (Fastify)، وواجهة واحدة (Next.js)، وقاعدة واحدة (PostgreSQL)، وتطبيقان (Flutter). لا طوابير ولا خدمات صغيرة: المهام المؤجلة صفوف في القاعدة، ويعملها السيرفر نفسه.

_One API, one web app, one database, two phone apps. Business rules live only in the API and in `packages/shared`; the web and the phone apps show what the server says. Branch isolation is enforced twice: in the query and by PostgreSQL row-level security._

الشرح الكامل ومعه مسار طلب واحد من أوله إلى آخره: [architecture.md](architecture.md). ولماذا كل شيء هكذا: [decisions.md](decisions.md)، وابحث فيه قبل أن تغيّر ما يبدو غريباً، فالأغلب أن سببه مكتوب.

## 4. قواعد لا تُكسر · Rules that hold it together

هي في [CONTRIBUTING.md](../CONTRIBUTING.md)، وهذه التي يُكلّف كسرها مالاً:

1. **النقد لا يُحسب مرتين.** كل حركة مال قيد متوازن في الدفتر `ledger_entries`. القيد لا يُعدّل ولا يُحذف، بل يُكتب عكسه. القاعدة نفسها ترفض غير ذلك.
2. **من يعدّ نقداً لا يرى المطلوب قبل أن يعدّ.** لا تضعه في جواب، ولا رسالة خطأ، ولا ملف.
3. **كل قراءة وكتابة باسم صاحبها:** `db.asActor`. و`db.asSystem` للدخول والمهام الداخلية وحدها.
4. **كل تغيير يكتب سجله** بـ`writeAudit` في المعاملة نفسها.
5. **حال الشحنة يتغير من مكان واحد:** `operations.service.ts`، حسب جدول `OPERATIONS`.
6. **ما تعتمد عليه نسخة منشورة من التطبيقين لا يتغير تحتها.** `test/app-contract.test.ts` يرفض ذلك.
7. **الترحيل المنشور لا يُعدّل.** يأتي بعده غيره، ويقبل النسخة السابقة من السيرفر وهو يعمل.
8. **لا بيانات حقيقية ولا أسرار في المستودع،** ولا في نسخة التدريب.

بعض الاختبارات تحرس القواعد لا الأقسام. إذا وقف واحد منها فاقرأ أول الملف، ففيه السبب:

| الاختبار في `apps/api/test` | ما يمنعه                                               |
| -------------------------- | ------------------------------------------------------ |
| `access.test.ts`           | فرع يقرأ أو يكتب بيانات فرع آخر                        |
| `exports.test.ts`          | قائمة بلا ملف Excel وPDF، ولم يُكتب لماذا                |
| `app-contract.test.ts`     | تغيير يكسر تطبيقاً على هواتف الناس                      |
| `documents.test.ts`        | مسار للتطبيقين أو دور جديد لم يُكتب في الوثائق          |
| `waiting.test.ts`          | قسم ينتظر حساباً أو محامياً، ويعمل قبل أن يُشغَّل           |
| `words.test.ts`            | كلمتان لشيء واحد في الشاشات، راجع [words.md](words.md) |
| `extending.test.ts`        | قسم جديد يحتاج تعديل غيره                              |

## 5. أين كل شيء · Where each thing is

| أريد أن أغيّر                    | أبدأ من                                                                          |
| ------------------------------- | -------------------------------------------------------------------------------- |
| قاعدة عمل                       | `apps/api/src/modules/<القسم>`، واختبارها بجانبها                                |
| شكل طلب أو جواب                 | `packages/shared/src/contracts`، ثم `pnpm contracts:dart` ليصل التطبيقين         |
| من يستطيع ماذا                  | `packages/shared/src/default-roles.ts`، ويصل القاعدة مع الترحيل                  |
| شاشة                            | `apps/web/src/app` للصفحة، و`apps/web/src/features` لقطعها                       |
| قائمة قسم أو مكان شاشة فيها     | `apps/web/src/lib/nav.ts` و`nav-tabs.ts`                                         |
| شرح شاشة، أو «يومك الأول»        | `apps/web/src/features/help`                                                     |
| جدول في القاعدة                 | `apps/api/src/db/schema`، ثم الخطوات في [adding-a-module.md](adding-a-module.md) |
| ملف Excel أو PDF                | `<القسم>.exports.ts` في قسمه، والرسم المشترك في `apps/api/src/exports`           |
| الملصق                          | `apps/api/src/modules/labels`                                                    |
| ما يحتاجه تطبيق هاتف من السيرفر | [phone-apps-api.md](phone-apps-api.md)                                           |
| البيانات الوهمية                | `apps/api/src/cli/demo`                                                          |
| إعداد في الخادم                 | [deployment.md](deployment.md)، وكل إعداد مشروح في جدوله                         |

قسم جديد كامل: [adding-a-module.md](adding-a-module.md)، ونسخة صغيرة تعمل منه في `apps/api/test/extending.test.ts`.

## 6. كيف يخرج تغيير · How a change ships

**الكود:** فرع، ثم الفحوص كلها، ثم طلب دمج. GitHub يعيدها، ولا يُدمج ما وقف فيها شيء.

**الخادم · Server:** النشر لا يحدث وحده. من يملك دخول الخادم يكتب:

```bash
cd dahab/deploy/production && git pull && ./production.sh update
```

يبني ويرحّل ويبدّل سيرفراً بعد سيرفر، فلا يقف العمل، ثم يطبع أمر الرجوع إلى ما قبله. أول تنصيب: [deploy/production](../deploy/production/README.md). ونسخة التدريب على خادم فيه غيرها: [deploy/training](../deploy/training/README.md).

**تطبيقا الهاتف · Phone apps:** ثبّت العقد، ثم `mobile/release/build.sh`، ثم `sign.sh`. الخطوات وترتيبها مع السيرفر في [deployment.md](deployment.md#نسخة-جديدة-من-التطبيقين). **مفتاح التوقيع واحد طول العمر:** إذا ضاع لا تُحدَّث النسخة التي على الهواتف أبداً.

**إضافة WooCommerce:** في `integrations/woocommerce`، ولها ملفها هناك.

## 7. كيف نسترجع · How to restore

كل شيء يُنسخ مشفراً إلى شركة غير المستضيفة: القاعدة كل دقيقة، والصور كل ليلة. **الاسترجاع يحتاج ملف `.env` المحفوظ**، وفيه مفتاح النسخ. بلا هذا الملف لا تفتح النسخ عند أحد.

| ما حدث                | الأمر، من `deploy/production`                                     |
| --------------------- | ---------------------------------------------------------------- |
| تحديث فيه عطل         | `git checkout <الالتزام السابق>` ثم `./production.sh update`      |
| ضاع الخادم            | خادم جديد، ومعه `.env`، ثم `./production.sh restore`             |
| مُسحت بيانات بخطأ شامل | `./production.sh restore '2027-03-01 14:25'`، وما كُتب بعدها يضيع |
| أريد أن أتأكد         | `./production.sh restore-test`، ويعمل وحده كل 30 يوماً            |

بمن يُتصل، وكم يأخذ كل واحد، وماذا يفعل الفرع حتى يرجع النظام: [خطة الطوارئ](deployment.md#خطة-الطوارئ). ومعنى كل تنبيه: [المراقبة](deployment.md#المراقبة).

`deploy/production/try.sh` يعيد كل هذا على جهاز فارغ بلا خادم حقيقي. شغّله مرة قبل أن تحتاجه.

## 8. ما يُسلَّم باليد · What is handed over in person

ليس في المستودع، ولا يعمل الخادم الحقيقي بدونه. مكانه مدير كلمات سر عند صاحب الشركة، ويُعطى لاسم معروف:

- [ ] دخول الخادم، وحساب شركة الاستضافة.
- [ ] `.env` للخادم الحقيقي. فيه `BACKUP_PASSWORD` و`SECRETS_KEY`.
- [ ] حساب مخزن النسخ الاحتياطية، عند شركة أخرى.
- [ ] مفتاحا توقيع التطبيقين: الحقيقي والتدريب.
- [ ] النطاق وعناوينه.
- [ ] المستودع على GitHub.
- [ ] خدمة المراقبة، ومن يرن هاتفه.
- [ ] الحسابات التي لم تُفتح بعد، حين تُفتح: الرسائل، وتنبيه الهاتف، ومخزن الصور، والمساعد.

بعد التسليم غيّر ما كان بيد الفريق السابق. تبديل `SECRETS_KEY` له خطوات: [deployment.md](deployment.md#تبديل-مفتاح-الأسرار).

## 9. حدود معروفة · Known limits

**مبني ومطفأ.** ينتظر حساباً مدفوعاً أو رأي المحامي، ولكل واحد مفتاح يشغّله: [الجدول](deployment.md#مبني-ومطفأ-ما-ينتظر-حساباً-مدفوعاً-أو-المحامي).

**مؤجل عمداً.** ولكل واحد متى يأتي وما يعتمد عليه: [decisions.md](decisions.md#مؤجل-عمداً).

**ما نعرفه من حدوده اليوم:**

- كل المبالغ بالدينار. الدولار مؤجل، ولا عمود له.
- الخادم واحد. إذا ضاع يقف العمل حتى يُسترجع، والفرع يعمل على الورق.
- قيس على 150,000 شحنة في اليوم وتسعة ملايين محفوظة. أكثر من ثلاث سنوات بهذا الحجم لم يُقس، وجدول الشحنات غير مقسم: [performance.md](performance.md#ما-لم-يُقس).
- لم يُضغط على جهاز الاستضافة نفسه، ولم يُقس الاسترجاع بقاعدة كبيرة. يُعملان قبل أول فرع حقيقي.
- تطبيقا الهاتف لأندرويد. مجلد iOS موجود، ولم يُنشر منه شيء.
- لا تتبع لموقع المندوب طول يومه. مكانه يُؤخذ حين يضغط زراً.
- المسح بالكاميرا في التطبيقين. لوحة التحكم تعمل بقارئ الباركود.
- دفعة التاجر نقد، من الفرع أو مع مندوب. لا حوالة مصرفية ولا محفظة.

## 10. أول أسبوع · First week

1. اقرأ [architecture.md](architecture.md) وأنت تتبع شحنة واحدة: أنشئها من البوابة، وأدخلها المخزن، ووزعها، وسلّمها. ثم افتح «سجل التغييرات» واقرأ من فعل ماذا.
2. اقرأ `apps/web/e2e/people/branch-day.spec.ts`: يوم فرع كامل بكل من فيه، مكتوباً كاختبار.
3. غيّر شيئاً صغيراً في شاشة، وشغّل الفحوص كلها.
4. نفّذ `deploy/production/try.sh`، ثم نصّب نسخة تدريب واسترجعها.
5. اسأل صاحب الشركة عن المؤجل: ماذا يأتي أولاً.
