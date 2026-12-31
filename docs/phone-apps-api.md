# ما يحتاجه تطبيقا الهاتف من السيرفر

يربط هذا الدليل شاشات المندوب والتاجر بمسارات الخادم واختبارات التكامل على قاعدة بيانات. تسجيل المسار على الخادم أو وجود استدعائه في الكود لا يثبت نشر الميزة على هواتف المستخدمين.

- المسارات بلا `/api/` في أولها، و`{}` مكان الرقم. كيف يدخل التطبيق ويحفظ ما فعله بلا إنترنت: [architecture.md](architecture.md#تطبيقا-الهاتف).
- شكل كل طلب وجواب في `/api/openapi.json` والسيرفر يعمل على جهاز المطور. وما تعتمد عليه النسخ المنشورة مثبت في `mobile/release/contract.jsonl`، وتغييره يوقف `test/app-contract.test.ts`.
- يحرس هذه الصفحة `apps/api/test/documents.test.ts`: مسار جديد للتطبيقين لم يُكتب هنا، أو اختبار تغيّر اسمه، يوقفه.

## تطبيق المندوب

| الشاشة                                       | مكانها في التطبيق                                  | مساراتها                                                                                                                                                                                                              |
| -------------------------------------------- | -------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| الدخول، والكلمة الجديدة، والهاتف الجديد      | `/login`، `/password`، `/device`                   | `GET health`، `POST auth/login`، `GET auth/me`، `POST auth/password`، `GET auth/device`، `POST auth/logout`                                                                                                           |
| يومي: قائمة الشحنات وبدء اليوم               | `/day`                                             | `GET courier-app/day`، `POST couriers/{}/day/accept`                                                                                                                                                                  |
| الطريق والمسح                                | `/day/road`، `/day/scan`                           | `GET courier-app/day`، `POST courier-app/shown`                                                                                                                                                                       |
| شحنة: اتصال، موقع، تأجيل، رفض، وأجرة ممن رفض | `/day/:number`، `fail`، `fail/:group`، `different` | `GET courier-app/reasons`، `POST courier-app/results`، `PUT courier-app/photos/{}`، `POST changes/{}/answer`، `POST shipments/{}/operations`                                                                          |
| التسليم والمبلغ                              | `amount`، `partial`، `swap`، `flaw`                | `POST courier-app/results`، `POST shipments/{}/amounts`، `POST shipments/{}/amounts/whole`، `PUT courier-app/photos/{}`                                                                                               |
| رمز الزبون عند الباب                         | `/day/:number`                                     | `POST courier-app/stops/{}/code`، `POST courier-app/stops/{}/code/check`، `POST courier-app/stops/{}/code/help`                                                                                                       |
| إنهاء اليوم: ما بقي معه، والنقد              | `/day/closing`، `scan`، `lost`                     | `POST courier-app/shown`، `DELETE courier-app/shown/{}`، `POST courier-app/reports`، `POST cash-closings/{}/answer`                                                                                                   |
| التجار: من يستلم منه                         | `/merchants`، `pickups/:id`، `miss`                | `GET courier-app/day`، `POST pickups/{}/set-out`، `POST pickups/{}/miss`                                                                                                                                              |
| العد عند التاجر                              | `/merchants/counts/:id`، `/merchants/label`        | `POST handovers`، `POST handovers/by-label`، `GET handovers/{}`، `POST handovers/{}/items`، `POST handovers/{}/items/remove`، `POST handovers/{}/send`، `POST handovers/{}/without-app`، `POST handovers/{}/call-off` |
| طرد يُسأل عنه: تغليفه أو قيمته                | `/merchants/counts/:id/:number`                    | `POST handovers/{}/packing`، `POST handovers/{}/packing/agreed`، `POST handovers/{}/value`، `POST handovers/{}/leave`، `PUT courier-app/photos/{}`                                                                    |
| حسابي: أيامي وأجرتي ونقصي                    | `/account`، `me`، `objection/:id`                  | `GET courier-app/days`، `POST courier-app/closings/{}/objection`، `GET exports/my-days`، `POST auth/logout`                                                                                                           |
| مندوبون يعملون معي، لمن تحته أحد وحده        | `/account/team`، `give/:courierId`، `take`         | `GET courier-app/team`، `POST courier-app/team/give`، `POST courier-app/taken-over`                                                                                                                                   |
| كشوف التوزيع: كل قائمة خرج بها               | `/account/me/manifests`، `:id`                     | `GET courier-app/manifests`، `GET courier-app/manifests/{}`، `GET exports/my-manifest`                                                                                                                                |
| المساعدة: حادث، خطر، نقد، مركبة              | `/help`، `danger`، `lost`، `cash`، `vehicle`       | `POST courier-app/reports`، `PUT courier-app/photos/{}`                                                                                                                                                               |
| شحنات زميل                                   | `/help/take`                                       | `POST courier-app/taken-over`، `POST courier-app/with-colleague`                                                                                                                                                      |
| الجرس: ما وصله وهو مشغول                     | `/day/notices`                                     | `GET courier-app/notices`، `GET courier-app/notices/unread`، `POST courier-app/notices/read`                                                                                                                          |

ما يحمله الهاتف ليعمل بلا إنترنت غير قائمة يومه: أسباب الإدارة وتفصيلها، ومن يعمل معه. يقرؤها مع القائمة كل نصف ساعة، ومن تحته مندوبون يقرأ ما معهم مع كل قائمة. وهاتف لم يقرأ الأسباب بعد يرسل المعنى وحده (`reason`) بلا رقم السبب (`reasonId`)، كالنسخ القديمة.

- النتيجة ومعها السبب والتفصيل وأجرة من رفض (`feePaid`) تُحفظ في الهاتف وتُرسل برقمها، فلا تُحسب مرتين. وطرود الطلب الواحد (`parcel.order`) تُفتح متتالية، ولكل طرد نتيجته.
- إعطاء الشحنات لمن يعمل معه يحتاج إنترنت، لأن العهدة تنتقل في السيرفر. كلها أو لا شيء، والإعادة لا تغير شيئاً.
- «أوقفها التاجر» و«لم يصل رمز التسليم» لا يظهران بين الأسباب: الأول يصل من التاجر، والثاني له طريقه عند الرمز.

التنبيه خارج التطبيق لا يعمل بعد. السيرفر جاهز له بمسارين لا يناديهما التطبيق، وينتظران حساب Firebase:

| الشيء                 | مساراته                                                         |
| --------------------- | --------------------------------------------------------------- |
| تنبيه الهاتف وهو مغلق | `PUT courier-app/push-device`، `DELETE courier-app/push-device` |

## تطبيق التاجر

| الشاشة                             | مكانها في التطبيق                                                 | مساراتها                                                                                                                                                                                                                                                                                                                                                                                  |
| ---------------------------------- | ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| الدخول، ونسيت كلمتي، وتفعيل الحساب | `/login`، `/forgot`، `/activation`                                | `GET merchant-app/auth`، `POST merchant-app/auth/login`، `POST merchant-app/auth/code`، `POST merchant-app/auth/password`، `GET merchant-app/activation`، `POST merchant-app/auth/logout`                                                                                                                                                                                                 |
| اختيار المتجر، وقبول دعوة فريق     | `/place`                                                          | `GET merchant-app/me`، `POST merchant-app/place`، `POST merchant-app/invites/accept`                                                                                                                                                                                                                                                                                                      |
| الرئيسية وما يحتاجني               | `/`، `needs`                                                      | `GET merchant-app/shipment-counts`، `GET merchant-app/shipments`، `GET merchant-app/amounts`، `POST merchant-app/amounts/{}/answer`، `GET merchant-app/late-shipments`، `POST merchant-app/late-shipments/{}/create`، `POST merchant-app/late-shipments/{}/delete`                                                                                                                        |
| العمل: ما يُجهّز ويُسلَّم للمندوب       | `/work`، `/batch`، `/batch/count`                                 | `GET merchant-app/handover-work`، `GET merchant-app/labels`، `POST merchant-app/pickups`، `PUT merchant-app/pickups/{}`، `POST merchant-app/pickups/{}/cancel`، `GET merchant-app/ready-parcels`                                                                                                                                                                                          |
| طلب جديد، ولصق رسالة الزبون        | `/new`                                                            | `GET merchant-app/areas`، `POST merchant-app/quote`، `POST merchant-app/shipments`، `POST merchant-app/late-shipments`، `POST merchant-app/message-reading`، `GET merchant-app/customers`، `POST merchant-app/customer-lookups`، `POST merchant-app/customer-lookups/{}/acceptance`                                                                                                       |
| الطلبات والبحث والمسح              | `/orders`، `search`، `/scan`                                      | `GET merchant-app/shipments`، `GET merchant-app/shipment-counts`                                                                                                                                                                                                                                                                                                                          |
| طلب واحد، وتعديله قبل الاستلام       | `/orders/:number`، `edit`، `moves`                                | `GET merchant-app/shipments/{}`، `PUT merchant-app/shipments/{}`، `POST merchant-app/shipments/{}/cancel`، `POST merchant-app/shipments/{}/photos`                                                                                                                                                                                                                                        |
| تغيير بعد الاستلام                   | `/orders/:number/changes/:kind`                                   | `POST merchant-app/shipments/{}/changes`، `POST merchant-app/shipments/{}/changes/{}/withdraw`، `POST merchant-app/shipments/{}/change-code`، `POST merchant-app/shipments/{}/amount`                                                                                                                                                                                                     |
| مشكلة في طلب                       | `/orders/:number/problem`                                         | `GET merchant-app/help`، `POST merchant-app/tickets`، `POST merchant-app/photos`                                                                                                                                                                                                                                                                                                          |
| سندات المندوب والراجع              | `/handovers`، `/handovers/:id`، `count`                           | `GET merchant-app/handovers`، `GET merchant-app/handovers/{}`، `POST merchant-app/handovers/{}/answer`، `POST merchant-app/handovers/{}/objections`، `POST merchant-app/pickup-checks/{}`                                                                                                                                                                                                 |
| رفع ملف طلبات                      | `/uploads`، `/uploads/:id`                                        | `GET merchant-app/shipment-uploads`، `GET merchant-app/shipment-uploads/template`، `POST merchant-app/shipment-uploads`، `GET merchant-app/shipment-uploads/{}`، `PUT merchant-app/shipment-uploads/{}/columns`، `GET merchant-app/shipment-uploads/{}/lines`، `PATCH merchant-app/shipment-uploads/{}/lines/{}`، `POST merchant-app/shipment-uploads/{}/create`، `GET exports/my-upload` |
| مالي وأين هو                       | `/money`، `places/:place`                                         | `GET merchant-app/money`، `GET merchant-app/dues`                                                                                                                                                                                                                                                                                                                                         |
| طلب المال وجزء منه                 | `/money/withdraw`                                                 | `GET merchant-app/payout-offer`، `POST merchant-app/payouts`، `POST merchant-app/payouts/{}/cancel`، `POST merchant-app/payouts/{}/confirm`                                                                                                                                                                                                                                               |
| رصيدي من النظام القديم             | `/money/old`                                                      | `GET merchant-app/opening`، `POST merchant-app/opening/answer`، `POST merchant-app/opening/requests/{}`                                                                                                                                                                                                                                                                                   |
| الكشوف                             | `/money/statements`، `:id`                                        | `GET merchant-app/payouts`، `GET merchant-app/payouts/{}`، `GET exports/my-payout`، `GET exports/my-payouts`                                                                                                                                                                                                                                                                              |
| دفعاتي السابقة                     | ملصق جاهز ثم الإصدار                                               | `GET merchant-app/blank-labels`                                                                                                                                                                                                                                                                                                                                                           |
| طلبات تنتظر الرد                   | المساعدة                                                          | `GET merchant-app/tickets/attention`                                                                                                                                                                                                                                                                                                                                                      |
| ملصق جاهز                          | إنشاء شحنة ← اختر المتجر ← ملصق جاهز                              | `POST merchant-app/blank-labels`، `GET merchant-app/blank-labels/{}`، `POST merchant-app/blank-labels/check`، `POST merchant-app/blank-labels/shipments`                                                                                                                                                                                                                                  |
| طلبات هذه الشحنة                   | ملف الشحنة ← عندي مشكلة                                           | `GET merchant-app/shipments/{}/help`                                                                                                                                                                                                                                                                                                                                                      |
| المساعدة والتذاكر                  | `/help`، `write`، `person`، `shipments`، `tickets`، `tickets/:id` | `GET merchant-app/help`، `GET merchant-app/tickets`، `GET merchant-app/tickets/{}`، `POST merchant-app/tickets`، `POST merchant-app/tickets/{}/steps`، `POST merchant-app/photos`، `GET merchant-app/photos/{}`                                                                                                                                                                           |
| المساعد الآلي                       | `/help`                                                           | `GET merchant-app/assistant`، `POST merchant-app/assistant/messages`، `GET merchant-app/assistant/tickets/{}`، `POST merchant-app/assistant/changes/{}/confirm`، `POST merchant-app/assistant/changes/{}/drop`                                                                                                                                                                            |
| التعويضات                          | `/help/compensations`، `:id`                                      | `GET merchant-app/compensations`، `GET merchant-app/compensations/{}`، `POST merchant-app/compensations/{}/answer`                                                                                                                                                                                                                                                                        |
| حسابي، ورقم جديد                   | `/account`، `phone`                                               | `POST merchant-app/owner-phone/code`، `PUT merchant-app/owner-phone`، `POST merchant-app/owner-code`، `POST merchant-app/customer-removals`                                                                                                                                                                                                                                               |
| القواعد، ومن يستلم المال           | `/account/rules`، `receivers`                                     | `GET merchant-app/rules`، `PUT merchant-app/rules`، `PUT merchant-app/payout-destination`                                                                                                                                                                                                                                                                                                 |
| الفريق وسجله                       | `/account/team`، `add`، `log`، `:id`                              | `GET merchant-app/team`، `POST merchant-app/team`، `PUT merchant-app/team/{}`، `POST merchant-app/team/{}/invite`، `POST merchant-app/team/{}/password`، `POST merchant-app/team/{}/stop`، `POST merchant-app/team/{}/resume`، `GET merchant-app/team-log`                                                                                                                                |
| ربط المتجر: المفاتيح               | `/account/link`، `new`، `:id`، `log`                              | `GET merchant-app/keys`، `POST merchant-app/keys`، `POST merchant-app/keys/{}/replace`، `POST merchant-app/keys/{}/end-old`، `POST merchant-app/keys/{}/stop`، `POST merchant-app/keys/{}/resume`، `POST merchant-app/keys/{}/try`، `GET merchant-app/keys/{}/log`، `POST merchant-app/keys/{}/deliveries/{}/resend`                                                                      |
| ربط المتجر: عنوان الإشعارات         | `/account/link/:id/webhook`                                       | `GET merchant-app/keys/{}/webhook`، `PUT merchant-app/keys/{}/webhook`، `POST merchant-app/keys/{}/webhook/ping`، `POST merchant-app/keys/{}/webhook/secret`، `POST merchant-app/keys/{}/webhook/resume`، `POST merchant-app/keys/{}/webhook/remove`                                                                                                                                      |
| ربط المتجر: رابط الطلبات           | `/account/link/:id/intake`                                        | `GET merchant-app/keys/{}/intake`، `POST merchant-app/keys/{}/intake`، `PUT merchant-app/keys/{}/intake`، `POST merchant-app/keys/{}/intake/retry`، `POST merchant-app/keys/{}/intake/remove`                                                                                                                                                                                             |
| موافقة على شريك                    | `/account/link`                                                   | `POST merchant-app/partner-asks/{}/answer`                                                                                                                                                                                                                                                                                                                                                |
| الجرس وتنبيهات الهاتف              | في كل شاشة                                                        | `GET merchant-app/notices`، `GET merchant-app/notices/unread`، `POST merchant-app/notices/read`، `PUT merchant-app/push-device`، `DELETE merchant-app/push-device`                                                                                                                                                                                                                        |

### نماذج الطلب وقنوات البيع وجرد الوصولات

يبيّن الجدول موضع الاستخدام في الكود الحالي. تعتمد الشاشات على المتجر المختار وصلاحيات العضو، وتتوفر إدارة النماذج والقنوات في نموذج الطلب ببوابة الويب.

| الشاشة                    | موضع الاستخدام                                                                                              | المسارات                                                          |
| ------------------------- | ---------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| طلب جديد، خطوة التفاصيل   | في كود الهاتف `/new`، يقرأ `OrderPresets` نماذج العضو الشخصية وقنوات المتجر عند فتح الخيارات               | `GET merchant-app/presets`                                        |
| حفظ نموذج شخصي أو تعطيله  | نموذج الطلب في بوابة التاجر على الويب. لا تُحفظ بيانات الزبون في النموذج                                     | `POST merchant-app/templates`، `DELETE merchant-app/templates/{}` |
| إضافة قناة بيع أو تعطيلها | نموذج الطلب في بوابة التاجر على الويب، لصاحب الحساب أو مدير المتجر المخوّل. يبقى سجل الطلبات السابقة محفوظاً | `POST merchant-app/channels`، `DELETE merchant-app/channels/{}`   |
| جرد الوصولات               | في كود الهاتف `/papers` وفي بوابة التاجر `/orders`، لمن يجهّز الشحنات أو ينشئها                             | `POST merchant-app/paper-check`                                   |

يطابق الجرد حتى 50 رمزاً في الطلب ضمن المتاجر المتاحة للعضو. تعني `matched` وجود شحنة واحدة، و`many` تعدد المطابقات، و`unknown` غياب مطابقة متاحة. لا يكشف الرد أسماء الزبائن أو هواتفهم، ولا يغيّر حالة الطباعة أو تسليم الشحنة.

## نموذج تطبيق التاجر الجديد

شاشات النموذج الذي اعتمده المالك، وأكثرها يعمل اليوم في بوابة التاجر على الويب بالمسارات نفسها. من يبنيها في التطبيق لا ينتظر شيئاً من السيرفر.

| في النموذج          | الشاشة                                                  | مساراتها                                                                                                                                                                                                                                                                                                                             |
| ------------------- | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| home                | الرئيسية                                                | `GET merchant-app/shipment-counts`، `GET merchant-app/money`، `GET merchant-app/notices/unread`                                                                                                                                                                                                                                      |
| new، saved          | الطلب الجديد: كتابة، أو رسالة، أو ملف                   | `GET merchant-app/areas`، `GET merchant-app/goods-asked`، `GET merchant-app/goods`، `POST merchant-app/quote`، `POST merchant-app/message-reading`، `POST merchant-app/shipments`، `POST merchant-app/shipment-uploads`                                                                                                              |
| print               | الملصقات، وما طُبع منها                                  | `GET merchant-app/labels`، `GET merchant-app/labels/waiting`، `POST merchant-app/labels/printed`                                                                                                                                                                                                                                     |
| hand                | للمندوب: طلبه، وموعده، والعد، وما يبقى عندي             | `GET merchant-app/handover-work`، `POST merchant-app/pickups`، `PUT merchant-app/pickups/{}`، `POST merchant-app/pickups/{}/cancel`، `GET merchant-app/ready-parcels`، `POST merchant-app/handovers/{}/answer`، `POST merchant-app/hold-back`، `GET exports/my-handover`                                                             |
| orders، order، scan | الطلبات                                                 | `GET merchant-app/shipments`، `GET merchant-app/shipments/{}`، `POST merchant-app/shipments/{}/changes`، `GET exports/my-shipments`، `GET exports/my-shipment`                                                                                                                                                                       |
| cash                | المال: طلبه وسحب الطلب والكشف                           | `GET merchant-app/money`، `GET merchant-app/payout-offer`، `POST merchant-app/payouts`، `POST merchant-app/payouts/{}/cancel`، `GET merchant-app/payouts/{}`، `GET exports/my-money`                                                                                                                                                 |
| prices              | أسعاري                                                  | `GET merchant-app/prices`، `GET exports/my-prices`                                                                                                                                                                                                                                                                                   |
| people              | زبائني                                                  | `GET merchant-app/customer-list`، `POST merchant-app/customer-removals`، `GET exports/my-customers`                                                                                                                                                                                                                                  |
| report              | تقريري                                                  | `GET merchant-app/report`، `GET exports/my-report`                                                                                                                                                                                                                                                                                   |
| help، guide، how    | المساعدة                                                | `GET merchant-app/help`، `GET merchant-app/tickets`، `POST merchant-app/tickets`، `GET exports/my-tickets`، `GET exports/my-ticket`، `GET exports/my-compensations`، `GET exports/my-compensation`                                                                                                                                   |
| news                | ما وصلني                                                | `GET merchant-app/notices`، `POST merchant-app/notices/read`                                                                                                                                                                                                                                                                         |
| more                | بضاعتي                                                  | `GET merchant-app/goods`، `POST merchant-app/goods`، `PUT merchant-app/goods/{}`، `GET exports/my-goods`                                                                                                                                                                                                                             |
| more                | متاجري                                                  | `GET merchant-app/stores`، `POST merchant-app/stores`، `PUT merchant-app/stores/{}`                                                                                                                                                                                                                                                  |
| more                | فريقي، ورسائلكم إلى هاتفي                               | `GET merchant-app/team`، `GET exports/my-team`، `GET exports/my-team-log`، `GET merchant-app/phone-messages`، `PUT merchant-app/phone-messages`                                                                                                                                                                                      |
| ليست في النموذج     | أضف طرداً إلى طلب محفوظ قبل استلامه. في بوابة الويب اليوم | `POST merchant-app/shipments/{}/parcels`                                                                                                                                                                                                                                                                                             |
| ليست في النموذج     | حساب الشريك: تجاره وطلباتهم وعمولته                     | `GET merchant-app/partner`، `GET merchant-app/partner/merchants`، `POST merchant-app/partner/merchants`، `GET merchant-app/partner/merchants/{}`، `GET merchant-app/partner/merchants/{}/dues`، `GET merchant-app/partner/merchants/{}/shipments`، `GET merchant-app/partner/merchants/{}/shipments/{}`، `GET exports/my-commission` |

## اختبار كل مسار

الاختبار المكتوب أوضحها، لا الوحيد. الأماكن تبدأ من `apps/api/`.

### `src/modules/amounts/amounts.test.ts`

| المسار                                  | الاختبار                                                         |
| --------------------------------------- | --------------------------------------------------------------- |
| `GET merchant-app/amounts`              | تقرر راجعها وطلب الموظف ينتظر، فلا يُوافق عليه                    |
| `POST merchant-app/amounts/{}/answer`   | من لا يوافق يطلب، ويصل طلبه من يوافق بلا مهلة                     |
| `POST merchant-app/shipments/{}/amount` | الزيادة ليست تخفيضاً، فلا حد لها                                  |
| `POST shipments/{}/amounts`             | يوافق من له الصلاحية، فيتغير المبلغ ويسلّم به المندوب بلا سؤال آخر |
| `PUT merchant-app/rules`                | فتح الطرد قاعدة يبدأ بها من يكتب شحنة جديدة                     |

### `src/modules/amounts/comes-back.test.ts`

| المسار                            | الاختبار                                                 |
| --------------------------------- | ------------------------------------------------------- |
| `POST shipments/{}/amounts/whole` | غيّر الزبون رأيه وأخذها كلها: يعود مبلغها بلا سؤال التاجر |

### `src/modules/assistant/chat.test.ts`

| المسار                                           | الاختبار                                                            |
| ------------------------------------------------ | ------------------------------------------------------------------ |
| `GET merchant-app/assistant`                     | تعطل النموذج: 503، ولا تبقى رسالته بلا جواب                          |
| `POST merchant-app/assistant/changes/{}/confirm` | تُعرض بقيمها من الشحنة، ولا يتغير شيء قبل التأكيد، ثم تُنفذ مرة واحدة |
| `POST merchant-app/assistant/changes/{}/drop`    | ألغاها: لا تُؤكد بعدها                                               |
| `POST merchant-app/assistant/messages`           | المحادثة القديمة تُمحى                                              |

### `src/modules/assistant/readings.test.ts`

| المسار                                  | الاختبار                                          |
| --------------------------------------- | ------------------------------------------------ |
| `GET merchant-app/assistant/tickets/{}` | بطاقة يؤكدها صاحبها من تطبيقه، فتُنفذ وتُحل تذكرته |

### `src/modules/auth/auth.test.ts`

| المسار               | الاختبار                                                                      |
| -------------------- | ---------------------------------------------------------------------------- |
| `POST auth/login`    | الرد نفسه لرقم غير مسجل ولكلمة سر خاطئة                                      |
| `POST auth/logout`   | الخروج وإنهاء جهاز آخر يبطلان الجلسة                                          |
| `POST auth/password` | أول دخول: تغيير الكلمة المؤقتة، ثم تفعيل الخطوتين، ثم رمز احتياطي لمرة واحدة |

### `src/modules/cash/cash.test.ts`

| المسار                         | الاختبار                                                         |
| ------------------------------ | --------------------------------------------------------------- |
| `POST cash-closings/{}/answer` | نقص 10,000 وأكد المندوب العدّ: يُقفل، وتُفتح قضية، وحق التاجر جاهز |

### `src/modules/changes/changes.test.ts`

| المسار                   | الاختبار                                       |
| ------------------------ | --------------------------------------------- |
| `POST changes/{}/answer` | يؤكد خلال عشر دقائق، ولا يسجل نتيجتها قبل جوابه |

### `src/modules/changes/own-changes.test.ts`

| المسار                                               | الاختبار                                                          |
| ---------------------------------------------------- | ---------------------------------------------------------------- |
| `POST merchant-app/shipments/{}/change-code`         | المدفوعة: بلا رمز لا يتغير عنوانها، ورمز شحنة لا يصلح لأخرى ولا مرتين |
| `POST merchant-app/shipments/{}/changes`             | عنوان يذكر منطقة أخرى يراجعه موظف، لأن الأجرة قد تتغير             |
| `POST merchant-app/shipments/{}/changes/{}/withdraw` | يتراجع قبل التأكيد فيعود القديم، ولا يتراجع بعده                  |

### `src/modules/courier-app/courier-app.test.ts`

| المسار                            | الاختبار                                                                     |
| --------------------------------- | --------------------------------------------------------------------------- |
| `GET courier-app/day`             | فيها ما يحتاجه عند الباب، وتنتقل الشحنة بين أقسامها                         |
| `POST courier-app/results`        | تُحفظ بترتيبها، والمعادة لا تُسجل مرتين                                        |
| `POST courier-app/taken-over`     | يأخذ شحنة زميل تعطلت مركبته: تدخل قائمته جديدة، والزيارة نفسها لا تُحسب مرتين |
| `POST courier-app/with-colleague` | يأخذ شحنة زميل تعطلت مركبته: تدخل قائمته جديدة، والزيارة نفسها لا تُحسب مرتين |

### `src/modules/courier-app/end-of-day.test.ts`

| المسار                        | الاختبار                                      |
| ----------------------------- | -------------------------------------------- |
| `DELETE courier-app/shown/{}` | بدّل رأيه: تعود إلى ما يُمسح أو يُعاد           |
| `POST courier-app/shown`      | حد ما يبقى معه يشمل ما مسحه ولم يؤكده الشاهد |

### `src/modules/courier-app/own-account.test.ts`

| المسار                                   | الاختبار                                    |
| ---------------------------------------- | ------------------------------------------ |
| `POST courier-app/closings/{}/objection` | يصل قضيته بكلماته مرة واحدة، ولا يعترض غيره |

### `src/modules/courier-days/courier-days.test.ts`

| المسار                         | الاختبار                                                            |
| ------------------------------ | ------------------------------------------------------------------ |
| `POST couriers/{}/day/accept`  | يوافق على العدد والمبلغ كما رآهما، وإذا تغيرا تُعرض القائمة من جديد |
| `POST shipments/{}/operations` | شحنة لم يعثر عليها تُفتح لها قضية، فلا تمنع إقفال بقية اليوم         |

### `src/modules/courier-days/courier-pay.test.ts`

| المسار                       | الاختبار          |
| ---------------------------- | ---------------- |
| `POST handovers/{}/call-off` | عدّ أُلغي لا أجر له |

### `src/modules/courier-days/main-courier.test.ts`

| المسار                       | الاختبار                                                    |
| ---------------------------- | ---------------------------------------------------------- |
| `GET courier-app/days`       | ما استلمه الثاني من التاجر أجره للرئيسي، ولا ينتقل إذا تغير |
| `GET courier-app/team`       | ما سلّمه الثاني على الرئيسي بعمولة الرئيسي، ويُعدّ معاً        |
| `POST courier-app/team/give` | كلها أو لا شيء، ومن يعمل تحته فقط، وإعادة الطلب لا تغير شيئاً |

### `src/modules/courier-devices/courier-devices.test.ts`

| المسار            | الاختبار                                      |
| ----------------- | -------------------------------------------- |
| `GET auth/device` | ينتظر، فيوافق مديره، فيعمل منه ولا يُسأل ثانية |
| `GET auth/me`     | غير المندوب يدخل كما كان                     |

### `src/modules/courier-reports/courier-reports.test.ts`

| المسار                     | الاختبار                                                |
| -------------------------- | ------------------------------------------------------ |
| `POST courier-app/reports` | سُجل بلا إنترنت: وقته من ساعة الهاتف نفسها، ولو كانت خطأ |

### `src/modules/customer-privacy/customer-privacy.test.ts`

| المسار                       | الاختبار                                        |
| ---------------------------- | ---------------------------------------------- |
| `GET merchant-app/customers` | آخر زبائنه في هاتفه بأحدث عنوان، بلا زبائن غيره |

### `src/modules/customers/member-lookups.test.ts`

| المسار                                             | الاختبار                                                   |
| -------------------------------------------------- | --------------------------------------------------------- |
| `POST merchant-app/customer-lookups`               | بحث زميله ليس له، لا للموافقة ولا للقراءة                   |
| `POST merchant-app/customer-lookups/{}/acceptance` | زبون في متجر ليس من متاجره، أو عند تاجر آخر: العنوان وحده |

### `src/modules/delivery-proof/delivery-proof.test.ts`

| المسار                                 | الاختبار                                                                    |
| -------------------------------------- | -------------------------------------------------------------------------- |
| `POST courier-app/stops/{}/code`       | خمس محاولات خاطئة تنهيه، والأحدث وحده يصلح                                   |
| `POST courier-app/stops/{}/code/check` | خمس محاولات خاطئة تنهيه، والأحدث وحده يصلح                                   |
| `POST courier-app/stops/{}/code/help`  | تصل المتابعة أول قائمتها، وتصدر بديلاً يحتاج صورة معه، ويصل تنبيه إلى المدير |

### `src/modules/handovers/handovers.test.ts`

| المسار                                      | الاختبار                                                                        |
| ------------------------------------------- | ------------------------------------------------------------------------------ |
| `GET exports/my-handover`                   | السند المطبوع فيه مكان التوقيعين، عندنا وعند التاجر                            |
| `GET handovers/{}`                          | من يعدّ النقد لا يرى في الكشف القديم مبلغ ما سُلّم ولم يُعدّ، ولا في ملفه             |
| `GET merchant-app/handover-work`            | موظف الكرادة لا يطلب للمنصور، ومن يدخل الطلبات لا يطلب مندوباً                    |
| `GET merchant-app/handovers`                | تاجر بلا تطبيق: يُكتب اسم من عدّ، ويراه صاحب الحساب مكتوباً بلا تأكيد من فريقه      |
| `GET merchant-app/handovers/{}`             | من يعدّ النقد لا يرى في الكشف القديم مبلغ ما سُلّم ولم يُعدّ، ولا في ملفه             |
| `GET merchant-app/ready-parcels`            | يعدّ طروده بكاميرته: ما جُهز في متجره وحده، وبكل رقم عليه                        |
| `POST handovers`                            | لا تصير بعهدتنا قبل أن يؤكد التاجر، وما لم يُمسح يبقى عنده باسمه                 |
| `POST handovers/by-label`                   | تاجر لم يطلب مندوباً: أول ملصق يفتح كشف مكانه، وما استلمه يبقى باسمه حتى المخزن |
| `POST handovers/{}/items`                   | لا تصير بعهدتنا قبل أن يؤكد التاجر، وما لم يُمسح يبقى عنده باسمه                 |
| `POST handovers/{}/items/remove`            | شحنة متجر آخر أو ممسوحة قبل قليل تُرفض، والممسوحة بالخطأ تخرج                   |
| `POST handovers/{}/send`                    | العدد مختلف: يعيد المندوب العد ثم يرسله من جديد                                |
| `POST handovers/{}/without-app`             | تاجر بلا تطبيق: يُكتب اسم من عدّ، ويراه صاحب الحساب مكتوباً بلا تأكيد من فريقه      |
| `POST merchant-app/handovers/{}/answer`     | أكده اثنان معاً: يُحسب الأول، ويعرف الثاني من أكده                                |
| `POST merchant-app/handovers/{}/objections` | من حمل الراجع لا يؤكده وحده، والمشرف يؤكده، ولصاحبه 48 ساعة ليعترض              |
| `POST merchant-app/pickups`                 | يختار من المواعيد المعروضة، ولا يُفتح طلبان لمكان واحد، والإعادة لا تكرره          |
| `POST merchant-app/pickups/{}/cancel`       | بعد خروج المندوب لا يغيّره التاجر، ومن لم يستلم يعيده إلى الفرع بسببه            |
| `POST pickups/{}/miss`                      | بعد خروج المندوب لا يغيّره التاجر، ومن لم يستلم يعيده إلى الفرع بسببه            |
| `POST pickups/{}/set-out`                   | بعد خروج المندوب لا يغيّره التاجر، ومن لم يستلم يعيده إلى الفرع بسببه            |

### `src/modules/handovers/pickup-checks.test.ts`

| المسار                               | الاختبار                                                                |
| ------------------------------------ | ---------------------------------------------------------------------- |
| `POST handovers/{}/packing`          | تخرج من العدد بصورتها، ويوافق التاجر من تطبيقه فتدخله، ويبقى قوله دليلاً |
| `POST handovers/{}/packing/agreed`   | التاجر بلا تطبيق: يُكتب اسمه، ويظهر أنه لم يجب من تطبيقه                 |
| `POST handovers/{}/value`            | لا تدخل العدد قبل الصورة والختم وموافقة المدير                          |
| `POST merchant-app/pickup-checks/{}` | يعيد تغليفها، فتبقى خارج العدد حتى تُمسح من جديد                        |
| `PUT courier-app/photos/{}`          | لا يقررها غير مدير فرعها، ولا يراها غيره                                 |

### `src/modules/labels/labels.test.ts`

| المسار                    | الاختبار                                                   |
| ------------------------- | --------------------------------------------------------- |
| `GET merchant-app/labels` | التاجر يطبع كل الجاهز، أو شحنة بعينها، والفرع يطبعها أيضاً |

### `src/modules/labels/printed-labels.test.ts`

| المسار                            | الاختبار                                                                  |
| --------------------------------- | ------------------------------------------------------------------------ |
| `GET merchant-app/labels/waiting` | ما طبعه موظفنا دفعة يراه التاجر مطبوعاً، ويخرج من «بلا ملصق» عندنا وعنده |

### `src/modules/manifests/manifests.test.ts`

| المسار                         | الاختبار                                                |
| ------------------------------ | ------------------------------------------------------ |
| `GET courier-app/manifests`    | فرع آخر لا يرى الكشف، والمندوب يرى كشوفه وحده في تطبيقه |
| `GET courier-app/manifests/{}` | فرع آخر لا يرى الكشف، والمندوب يرى كشوفه وحده في تطبيقه |

### `src/modules/merchant-approvals/merchant-approvals.test.ts`

| المسار                               | الاختبار                                                     |
| ------------------------------------ | ----------------------------------------------------------- |
| `GET merchant-app/activation`        | لا يدخل قبل التفعيل، وبعده يسجل الشحنات فقط حتى توافق الإدارة |
| `POST merchant-app/team/{}/password` | يعطيه صاحب الحساب كلمة مؤقتة، ولا يفتح له المال              |

### `src/modules/merchant-business/merchant-business.test.ts`

| المسار                                | الاختبار                                                               |
| ------------------------------------- | --------------------------------------------------------------------- |
| `GET exports/my-customers`            | كل زبون مرة عند آخر طلب له، بأعداد طلباته من هذا التاجر وحده          |
| `GET exports/my-prices`               | سعر متجر وحده، وموظف لا يرى الأجرة لا يراه، والتاجر الآخر يرى سعره هو     |
| `GET exports/my-report`               | ما أُضيف في هذه الأيام وما صار به، والراجع بأسبابه، والمال لما وصل وحده |
| `GET merchant-app/customer-list`      | الصفحات لا تكرر زبوناً ولا تنساه                                         |
| `GET merchant-app/prices`             | سعر متجر وحده، وموظف لا يرى الأجرة لا يراه، والتاجر الآخر يرى سعره هو     |
| `GET merchant-app/report`             | أيام معكوسة أو أطول من ثلاثة أشهر مرفوضة، والمحاسب عمله الكشوف         |
| `POST merchant-app/customer-removals` | موظف متجر يرى زبائن متجره، ومن حذفه التاجر لا يعود إلا بطلب جديد        |

### `src/modules/merchant-help/merchant-help.test.ts`

| المسار                                      | الاختبار                                                                    |
| ------------------------------------------- | -------------------------------------------------------------------------- |
| `GET exports/my-compensation`               | ملفاته الأربعة تنزل Excel وPDF، ولا تنزل لمن لا صلاحية له                      |
| `GET exports/my-compensations`              | ملفاته الأربعة تنزل Excel وPDF، ولا تنزل لمن لا صلاحية له                      |
| `GET exports/my-ticket`                     | ملفاته الأربعة تنزل Excel وPDF، ولا تنزل لمن لا صلاحية له                      |
| `GET exports/my-tickets`                    | ملفاته الأربعة تنزل Excel وPDF، ولا تنزل لمن لا صلاحية له                      |
| `GET merchant-app/compensations/{}`         | تاجر آخر لا يرى التعويض ولا يجيب عنه                                         |
| `GET merchant-app/help`                     | من لا يرى الأجرة لا يعرف مبلغ التعويض، ومن لا مطالبات له لا يراه                |
| `GET merchant-app/shipments/{}/help`        | قبل الاستلام لا يظهر سوى طلب آخر مربوط بالشحنة ولا تُكشف شحنة غيره              |
| `GET merchant-app/tickets/attention`        | عدد المنتظر من كامل النطاق وأقدم ثلاثة أولاً ويخرج الطلب بعد الرد             |
| `GET merchant-app/tickets`                  | ما سأل عنه الزبون يبقى بيننا وبينه                                         |
| `GET merchant-app/tickets/{}`               | يقرأ ما كُتب له، ولا يصله ما بيننا                                           |
| `POST merchant-app/compensations/{}/answer` | المحاسب يعترض بسبب مكتوب: يدخل ما وافقنا عليه، وينظر في الزيادة من لم يقرر |
| `POST merchant-app/tickets`                 | شحنة تأخرت: تصل الدعم بأولوية عالية، ومعها موعد ردنا                       |
| `POST merchant-app/tickets/{}/steps`        | يؤكد ويقيّم، ثم يفتحها من جديد خلال سبعة أيام فقط                            |

### `src/modules/merchant-keys/merchant-keys.test.ts`

| المسار                              | الاختبار                                                              |
| ----------------------------------- | -------------------------------------------------------------------- |
| `GET merchant-app/keys`             | عشرة مفاتيح تعمل على الأكثر                                           |
| `POST merchant-app/keys`            | حد الدقيقة للحساب كله، لا لكل مفتاح                                   |
| `POST merchant-app/keys/{}/end-old` | مفتاح عرفه غيره ينتهي لحظة تبديله، والقديم بعد تبديل عادي يُنهى باليد |
| `POST merchant-app/keys/{}/replace` | عند التبديل يعمل الاثنان يوماً، ثم الجديد وحده                         |
| `POST merchant-app/keys/{}/resume`  | يعمل من سيرفراته وحدها، ويقف مؤقتاً حتى يعيده صاحبه                   |
| `POST merchant-app/keys/{}/stop`    | الإيقاف فوري، ويبقى في سجل الفريق                                     |
| `POST merchant-app/owner-code`      | الحقيقي يحتاج رمزاً جديداً، والرمز لمفتاح واحد                         |

### `src/modules/merchant-money/merchant-money.test.ts`

| المسار                                 | الاختبار                                                    |
| -------------------------------------- | ---------------------------------------------------------- |
| `GET exports/my-payout`                | ملاحظة موظفينا على دفعة جارية لا تصل التاجر، وسبب الرفض يصله |
| `GET exports/my-payouts`               | ملفاته الثلاثة تنزل Excel وPDF                              |
| `GET merchant-app/money`               | كل دينار في خانته، والمجموع هو كل المستحق                  |
| `GET merchant-app/payout-offer`        | جزء من المبلغ: يصله ما عُرض عليه قبل أن يطلب                |
| `GET merchant-app/payouts`             | تاجر آخر لا يفتح الكشف ولا أسطره ولا يلغيه                    |
| `GET merchant-app/payouts/{}`          | الشك فيه لا يصله من سبب الرفض                               |
| `POST merchant-app/payouts`            | الضغط مرتين طلب واحد                                       |
| `POST merchant-app/payouts/{}/cancel`  | يلغيه من طلبه أو صاحب الحساب، ولا يلغي المحاسب طلب غيره     |
| `POST merchant-app/payouts/{}/confirm` | الحالة 7: يتوقف الطلب حتى يؤكده صاحب الحساب، ثم يكمل       |
| `PUT merchant-app/payout-destination`  | بعد تغييرها لا يخرج مال يوماً كاملاً، ثم لا يستلم غير المسجلين  |

### `src/modules/merchant-presets/merchant-presets.test.ts`

| المسار                             | الاختبار                                                                        |
| ---------------------------------- | ------------------------------------------------------------------------------ |
| `GET merchant-app/presets`         | قنوات مشتركة في المتجر ونماذج شخصية حتى بين موظفين فيه                         |
| `POST merchant-app/templates`      | لا يقبل النموذج بيانات الزبون أو قيمًا لا تصح عند كتابة الشحنة                    |
| `DELETE merchant-app/templates/{}` | الاسم محفوظ مرة واحدة للمتجر الافتراضي، والتعطيل يحفظ التاريخ ولا يعيد ربط القناة |
| `POST merchant-app/channels`       | قنوات مشتركة في المتجر ونماذج شخصية حتى بين موظفين فيه                         |
| `DELETE merchant-app/channels/{}`  | الاسم محفوظ مرة واحدة للمتجر الافتراضي، والتعطيل يحفظ التاريخ ولا يعيد ربط القناة |

### `src/modules/merchant-shipments/channel-orders.test.ts`

| المسار                          | الاختبار                                                                    |
| ------------------------------- | -------------------------------------------------------------------------- |
| `POST merchant-app/paper-check` | الجرد يتطلب التجهيز أو الإنشاء ويطابق الدفعة دون كشف أسماء أو هواتف الزبائن |

### `src/modules/merchant-shipments/late-shipments.test.ts`

| المسار                                       | الاختبار                                                   |
| -------------------------------------------- | --------------------------------------------------------- |
| `GET merchant-app/late-shipments`            | القرار لصاحب الحساب وحده، ولا يراها مدير متجره ولا تاجر آخر |
| `POST merchant-app/late-shipments`           | أُوقف قبل أن تصل: لا تُنشأ، وينشئها صاحب الحساب كما كُتبت     |
| `POST merchant-app/late-shipments/{}/create` | أُوقف قبل أن تصل: لا تُنشأ، وينشئها صاحب الحساب كما كُتبت     |
| `POST merchant-app/late-shipments/{}/delete` | ما حذفه لا يعود، ولا يبقى عندنا هاتف الزبون                 |

### `src/modules/merchant-shipments/merchant-shipments.test.ts`

| المسار                                  | الاختبار                                                              |
| --------------------------------------- | -------------------------------------------------------------------- |
| `GET exports/my-shipment`               | ملفه بكلمات شاشته، وما كتبه هو يبقى كما كتبه                         |
| `GET exports/my-shipments`              | ملفه بكلمات شاشته، وما كتبه هو يبقى كما كتبه                         |
| `GET merchant-app/areas`                | مناطق محافظته أولاً، ولو سبقتها غيرها في ترتيب الحروف                  |
| `GET merchant-app/shipment-counts`      | الرقم الخطأ والعنوان الناقص في «تحتاجك» حتى يُصححا، والراجعة في قسمها |
| `GET merchant-app/shipments`            | البحث بهاتف الزبون يجد طلبه، ولو صح الهاتف رقمَ شحنة                  |
| `POST merchant-app/message-reading`     | رسالة الزبون تُرتب في الحقول، وما فيه شك يبقى فارغاً                   |
| `POST merchant-app/shipments`           | شحنة من التطبيق تصل فرع المتجر بسعرها، وفيها اسم من أنشأها           |
| `POST merchant-app/shipments/{}/cancel` | يعدّلها فتُحسب أجرتها من جديد، ويلغيها، ويبقى ذلك في سجل الفريق باسمه  |
| `PUT merchant-app/shipments/{}`         | يعدّلها فتُحسب أجرتها من جديد، ويلغيها، ويبقى ذلك في سجل الفريق باسمه  |

### `src/modules/merchant-shipments/blank-labels.test.ts`

| المسار                                     | الاختبار                                                        |
| ------------------------------------------ | -------------------------------------------------------------- |
| `GET merchant-app/blank-labels`            | يستعيد المُصدر دفعات متجره فقط ويُحدّث الباقي بعد الربط           |
| `POST merchant-app/blank-labels`           | دفعة واحدة عند تكرار الإصدار ولا تُنشأ شحنات قبل الربط            |
| `GET merchant-app/blank-labels/{}`         | دفعة واحدة عند تكرار الإصدار ولا تُنشأ شحنات قبل الربط            |
| `POST merchant-app/blank-labels/check`     | لا ينتقل الملصق بين المتاجر ولا يراه من لا ينشئ الشحنات           |
| `POST merchant-app/blank-labels/shipments` | التراجع عن الحجز عند الرفض، وموظف واحد يربط الورقة عند التزامن |

### `src/modules/merchant-shipments/own-place.test.ts`

| المسار                             | الاختبار                                                             |
| ---------------------------------- | ------------------------------------------------------------------- |
| `GET merchant-app/shipments/{}`    | من يده إلى يد الزبون: كل خطوة بمكانها، وكل عدد يفتح ما يعدّه         |
| `POST merchant-app/hold-back`      | الإعادة لا تُسجل مرتين، وما استلمناه يُرفض كله، وما ليس له لا يوجد       |
| `POST merchant-app/labels/printed` | ما استلمناه بين الطباعة والجواب لا يمنع تسجيل الباقي، والإعادة لا تُسجل |

### `src/modules/merchant-shipments/parcel-photos.test.ts`

| المسار                                  | الاختبار                     |
| --------------------------------------- | --------------------------- |
| `POST merchant-app/shipments/{}/photos` | صورة شحنة لا تصلح لشحنة أخرى |

### `src/modules/merchant-shop/own-goods.test.ts`

| المسار                      | الاختبار                                                     |
| --------------------------- | ----------------------------------------------------------- |
| `GET exports/my-goods`      | كل تاجر يرى بضاعته ويغيّرها وحده، ومن لا يكتب الطلبات لا يصلها |
| `GET merchant-app/goods`    | كل تاجر يرى بضاعته ويغيّرها وحده، ومن لا يكتب الطلبات لا يصلها |
| `POST merchant-app/goods`   | الاسم لا يتكرر عند التاجر نفسه ولو كتبه اثنان معاً             |
| `PUT merchant-app/goods/{}` | تعديل الطلب يبدل بضاعته، ونسخة قديمة لا تعرفها لا تمحوها      |

### `src/modules/merchant-shop/own-stores.test.ts`

| المسار                       | الاختبار                                               |
| ---------------------------- | ----------------------------------------------------- |
| `GET merchant-app/stores`    | اثنان يفتحان الاسم نفسه معاً: واحد ينجح                 |
| `POST merchant-app/stores`   | اثنان يفتحان الاسم نفسه معاً: واحد ينجح                 |
| `PUT merchant-app/stores/{}` | اسم لا يتكرر، ومتجر مفتوح واحد على الأقل، والموقوف يعود |

### `src/modules/merchant-team/merchant-team.test.ts`

| المسار                               | الاختبار                                                                      |
| ------------------------------------ | ---------------------------------------------------------------------------- |
| `GET exports/my-team`                | لصاحب الحساب، ويُكتب في سجله. ومغلق لمدير المتجر حتى يُفتح له                  |
| `GET exports/my-team-log`            | لصاحب الحساب، ويُكتب في سجله. ومغلق لمدير المتجر حتى يُفتح له                  |
| `GET merchant-app/me`                | صاحب الحساب يفعّل حسابه برمز على رقمه، ويدخل إلى تاجره مباشرة                 |
| `GET merchant-app/team`              | تاجر بلا متاجر: مديره يرى فريقه ويضيف ويوقف، ولا يرى المحاسب                   |
| `GET merchant-app/team-log`          | كل فعل باسم صاحبه في سجل الفريق                                              |
| `POST merchant-app/auth/code`        | رقم لا نعرفه يأخذ الجواب نفسه ولا تصله رسالة                                   |
| `POST merchant-app/auth/login`       | الجهاز الجديد يحتاج رمزاً، والمعروف تكفيه الكلمة                              |
| `POST merchant-app/auth/logout`      | الجهاز الجديد يحتاج رمزاً، والمعروف تكفيه الكلمة                              |
| `POST merchant-app/auth/password`    | كلمة جديدة تُخرجه من كل أجهزته                                                |
| `POST merchant-app/invites/accept`   | من لم يثبت رقمه برمز لا يقبل دعوة، ولو كان يدخل بكلمته                        |
| `POST merchant-app/owner-phone/code` | لا ينتقل الحساب إلى رقم تاجر آخر أو موظف عندنا، ولا ينقله موظفه                |
| `POST merchant-app/place`            | يعمل عند تاجرين وأوقفه أحدهما: يبقى عمله عند الثاني                          |
| `POST merchant-app/team`             | مدير المتجر يضيف لمتجره أربعة أعمال، ولا يظهر له المحاسب ويرفضه السيرفر       |
| `POST merchant-app/team/{}/invite`   | الدعوة 48 ساعة، وتُعاد بضغطة                                                  |
| `POST merchant-app/team/{}/resume`   | ولا يفك قيداً وضعه صاحب الحساب، ولا يعيد من أوقفه                               |
| `POST merchant-app/team/{}/stop`     | لا يوقف من يعمل في الكرادة والمنصور، ولا من فُتحت له صلاحية. صاحب الحساب يوقفهما |
| `PUT merchant-app/owner-phone`       | صاحب الحساب ينقله إلى رقم جديد برمزين، ويتوقف خروج ماله يوماً                 |
| `PUT merchant-app/team/{}`           | من له المال يرى الحساب كله. وتبديل عمله يعيد الصلاحيات والحدين إلى الأصل       |

### `src/modules/messages/announcements.test.ts`

| المسار                            | الاختبار                                               |
| --------------------------------- | ----------------------------------------------------- |
| `GET merchant-app/phone-messages` | رسالة لكل صاحب حساب إلا من أوقفها، والتنبيه يصل الجميع |
| `PUT merchant-app/phone-messages` | رسالة لكل صاحب حساب إلا من أوقفها، والتنبيه يصل الجميع |

### `src/modules/notices/notices.test.ts`

| المسار                            | الاختبار                                                     |
| --------------------------------- | ----------------------------------------------------------- |
| `DELETE merchant-app/push-device` | الهاتف لمن دخل منه آخراً، ويزول بالخروج وبإزالة التطبيق      |
| `GET courier-app/notices`         | المندوب يرى ما له وحده، وموظف المخزن لا صندوق له             |
| `GET merchant-app/notices`        | المال لمن له المال، والتعويض لمن يتابع المطالبات أيضاً       |
| `GET merchant-app/notices/unread` | كل واحد يقرأ ما له، واحداً أو كل ما ظهر أمامه                |
| `POST merchant-app/notices/read`  | كل واحد يقرأ ما له، واحداً أو كل ما ظهر أمامه                |
| `PUT merchant-app/push-device`    | يخرج مرة واحدة إلى هاتف صاحبه، وبلا اسم زبون ولا هاتف ولا مبلغ |

### `src/modules/opening-balances/opening-balances.test.ts`

| المسار                                  | الاختبار                                                            |
| --------------------------------------- | ------------------------------------------------------------------ |
| `GET exports/my-money`                  | ينزّل كشفه القديم وحده ملفاً                                         |
| `GET merchant-app/dues`                 | اعتراض على خصم يوقف الخصم وحده، والمرفوض يعود كما كان              |
| `GET merchant-app/opening`              | بلا ورقة ينتظر أن يقول التاجر إنها له                               |
| `POST merchant-app/opening/answer`      | «لم أجدها» لرقم في كشفه أو بين شحناته: نقول له أين هو              |
| `POST merchant-app/opening/requests/{}` | ن5: نقص حقه ينتظر موافقته، ولو كان القديم قد دُفع. وبلا موافقته قضية |

### `src/modules/organization/branch-stages.test.ts`

| المسار                    | الاختبار                                                 |
| ------------------------- | ------------------------------------------------------- |
| `POST merchant-app/quote` | فرع أوقف الجديد لا تخرج منه شحنة جديدة، ويعود بمسح السبب |

### `src/modules/partners/partner-portal.test.ts`

| المسار                                               | الاختبار                                                                           |
| ---------------------------------------------------- | --------------------------------------------------------------------------------- |
| `GET exports/my-commission`                          | ملفه كما في الشاشة، وفيه كلام التاجر                                               |
| `GET merchant-app/partner`                           | من له حساب عندنا ينتظر موافقته، ولا يُفتح شيء منه ولا يُعرف رقمه قبلها                |
| `GET merchant-app/partner/merchants`                 | يجده برقم طلبه، وبهاتفه، وببعض اسمه. وطلب تاجر ليس معه لا يجد أحداً                 |
| `GET merchant-app/partner/merchants/{}`              | طلباته وأرقامه وماله، بلا من يستلم ماله                                            |
| `GET merchant-app/partner/merchants/{}/dues`         | طلباته وأرقامه وماله، بلا من يستلم ماله                                            |
| `GET merchant-app/partner/merchants/{}/shipments`    | طلباته وأرقامه وماله، بلا من يستلم ماله                                            |
| `GET merchant-app/partner/merchants/{}/shipments/{}` | طلباته وأرقامه وماله، بلا من يستلم ماله                                            |
| `POST merchant-app/partner/merchants`                | الجديد يعمل فوراً، ورقمه عند الشريك هاتفه إن لم يكتب غيره. والضغطة الثانية لا تكرره |

### `src/modules/partners/partners.test.ts`

| المسار                                     | الاختبار                        |
| ------------------------------------------ | ------------------------------ |
| `POST merchant-app/partner-asks/{}/answer` | لا يُسأل ثانية قبل أسبوع من رفضه |

### `src/modules/photos/photos.test.ts`

| المسار                       | الاختبار                     |
| ---------------------------- | --------------------------- |
| `GET merchant-app/photos/{}` | الصورة المقلوبة تُحفظ معتدلة |
| `POST merchant-app/photos`   | 60 صورة في اليوم للموظف     |

### `src/modules/public-api/intake/intake.test.ts`

| المسار                                    | الاختبار                                                  |
| ----------------------------------------- | -------------------------------------------------------- |
| `GET merchant-app/keys/{}/intake`         | الناقص يبقى بسببه، وتصحيحه في النظام يحل محله            |
| `GET merchant-app/keys/{}/log`            | السجل لا يحفظ الرابط، والطلبات تُحذف بعد أيام              |
| `POST merchant-app/keys/{}/intake`        | ما نرفضه لا يحجب ما بعده ولو كثر                          |
| `POST merchant-app/keys/{}/intake/remove` | الرابط لمن يحمله: القديم والمحذوف وما لمفتاح توقف لا تعمل |
| `PUT merchant-app/keys/{}/intake`         | أول طلب ينتظر المطابقة، ونخمّن حقوله، ثم تُنشأ شحنته       |

### `src/modules/reasons/reasons.test.ts`

| المسار                    | الاختبار                                                  |
| ------------------------- | -------------------------------------------------------- |
| `GET courier-app/reasons` | يأخذ من السيرفر ما يظهر منها، وما أُخفي سببه يختفي تفصيله |

### `src/modules/shipment-uploads/shipment-uploads.test.ts`

| المسار                                            | الاختبار                                            |
| ------------------------------------------------- | -------------------------------------------------- |
| `GET exports/my-upload`                           | المرفوض ينزل بأعمدة ملفه وسببه، ويُرفع بعد تصحيحه   |
| `GET merchant-app/shipment-uploads`               | من رفعه وصاحب الحساب، ولا يرفع من لا ينشئ            |
| `GET merchant-app/shipment-uploads/template`      | النموذج الذي نعطيه نقرؤه                           |
| `GET merchant-app/shipment-uploads/{}`            | الهاتف والمبلغ نفسهما: لا تُنشأ حتى يقول             |
| `PATCH merchant-app/shipment-uploads/{}/lines/{}` | يعرض ما فهمه من الجاهز، ويصحح سطراً مرفوضاً في مكانه |
| `POST merchant-app/shipment-uploads`              | النموذج الذي نعطيه نقرؤه                           |
| `POST merchant-app/shipment-uploads/{}/create`    | ملف كبير يُنشأ على دفعات                            |
| `PUT merchant-app/shipment-uploads/{}/columns`    | ما لم نعرفه يختاره، والمبالغ بالألف إذا وافق        |

### `src/modules/shipments/add-parcel.test.ts`

| المسار                                   | الاختبار                                                       |
| ---------------------------------------- | ------------------------------------------------------------- |
| `POST merchant-app/shipments/{}/parcels` | يضيفه وهو عنده، والمطبوع قبله يُطبع من جديد لأن العدد عليه تغيّر |

### `src/modules/shipments/goods.test.ts`

| المسار                         | الاختبار                                        |
| ------------------------------ | ---------------------------------------------- |
| `GET merchant-app/goods-asked` | بلا تغيير القيمة اختيارية ولا تُطلب صورة، كما كان |

### `src/modules/webhooks/webhooks.test.ts`

| المسار                                           | الاختبار                                                        |
| ------------------------------------------------ | -------------------------------------------------------------- |
| `GET merchant-app/keys/{}/webhook`               | بعد ثلاثة أيام يتوقف ويُكتب السبب، ويعيده صاحبه فيصل ما فاته     |
| `POST merchant-app/keys/{}/deliveries/{}/resend` | بعد كل محاولاته يبقى في السجل، ويُعاد بضغطة                      |
| `POST merchant-app/keys/{}/try`                  | «جرّب الآن» يمر بشحنة تجريبية حتى التسليم، فيصل كل حال إلى نظامه |
| `POST merchant-app/keys/{}/webhook/ping`         | التوقيع يطابق معيار Standard Webhooks                          |
| `POST merchant-app/keys/{}/webhook/resume`       | بعد ثلاثة أيام يتوقف ويُكتب السبب، ويعيده صاحبه فيصل ما فاته     |
| `POST merchant-app/keys/{}/webhook/secret`       | تبديل السر: يوم كامل بالتوقيعين                                |
| `PUT merchant-app/keys/{}/webhook`               | «جرّب الآن» يمر بشحنة تجريبية حتى التسليم، فيصل كل حال إلى نظامه |

### `test/app-build.test.ts`

| المسار       | الاختبار                                                               |
| ------------ | --------------------------------------------------------------------- |
| `GET health` | القديمة تُرد، والمقبولة ولوحة التحكم تمران، وعنوان الجديدة يبقى مفتوحاً |

### `test/apps/courier.test.ts`

| المسار                           | الاختبار                                                                |
| -------------------------------- | ---------------------------------------------------------------------- |
| `DELETE courier-app/push-device` | هاتف المندوب يستلم التنبيه، ولا يستلمه بعد أن يوقفه                     |
| `GET courier-app/notices/unread` | جرس المندوب: يعدّ ما لم يقرأه، ويقرأ واحداً ثم الباقي                    |
| `POST courier-app/notices/read`  | جرس المندوب: يعدّ ما لم يقرأه، ويقرأ واحداً ثم الباقي                    |
| `POST handovers/{}/leave`        | تغليف ضعيف لم يُحسم أمره: يتركها المندوب عند التاجر، ويكمل العدد بغيرها |
| `PUT courier-app/push-device`    | هاتف المندوب يستلم التنبيه، ولا يستلمه بعد أن يوقفه                     |

### `test/apps/merchant.test.ts`

| المسار                                       | الاختبار                                                                         |
| -------------------------------------------- | ------------------------------------------------------------------------------- |
| `GET merchant-app/auth`                      | شاشة الدخول تعرف من أين يأتي الرمز، قبل أن يدخل أحد                             |
| `GET merchant-app/compensations`             | تعويضاته في قائمة، وليس فيها ما لغيره                                           |
| `GET merchant-app/rules`                     | قواعد المبلغ: صاحب الحساب يقرأ ما حفظه، ولا يراها موظفه                          |
| `GET merchant-app/shipment-uploads/{}/lines` | أسطر الملف صفحة بعد صفحة، وحسب ما ينقصها                                        |
| `POST merchant-app/keys/{}/intake/retry`     | «أعد المحاولة» في رابط الطلبات: لا تعمل والمفتاح متوقف، وتكمل ما بقي بعد أن يعمل |
| `POST merchant-app/keys/{}/webhook/remove`   | يحذف عنوان الإشعارات من مفتاحه، فلا يبقى له عنوان ولا سر                           |
| `PUT merchant-app/pickups/{}`                | يغيّر موعد المندوب قبل أن يخرج إليه، ولا يغيّره بعدها                              |

### `test/exports.test.ts`

| المسار                    | الاختبار              |
| ------------------------- | -------------------- |
| `GET exports/my-days`     | كلها تخرج Excel وPDF |
| `GET exports/my-manifest` | كلها تخرج Excel وPDF |
