# تنصيب نسخة التدريب

النظام كله ببيانات وهمية: لوحة التحكم وبوابة التاجر والسيرفر وقاعدته، وتطبيق التاجر وتطبيق المندوب يُفتحان من المتصفح. تعمل داخل Docker بجانب تطبيقات أخرى على الخادم نفسه. **لا تُدخل فيها بيانات حقيقية:** رموز الدخول فيها تظهر لكل من يفتح العنوان.

## ما تحتاجه

- خادم x86_64 فيه Docker مع Compose وBuildx، و`git` و`openssl`.
- وقت البناء: 4.5 غيغابايت ذاكرة فارغة و17 غيغابايت قرص. وبعده تكفيها ذاكرة 2 غيغابايت وقرص 6. والبناء يأخذ نحو عشر دقائق بمعالجين، وقد يأخذ ضعفها بمعالج واحد. التنصيب يفحص هذا قبل أن يبدأ.
- أربعة أسماء تشير إلى الخادم، مثل `training.example.com` و`merchant.training.example.com` و`courier.training.example.com` و`portal.training.example.com` لبوابة التاجر على الحاسوب. أربعة وليس واحداً، فلا يخلط المتصفح دخول الموظف ودخول التاجر.
- خادم ويب يعمل أصلاً (nginx أو Caddy)، وهو من يحمل شهادة HTTPS. بلا HTTPS لا يعمل الدخول ولا الكاميرا.

## التنصيب

خذ نسخة كاملة من الخادم (snapshot) من لوحة الشركة المستضيفة أولاً. ثم:

```bash
git clone --depth 1 https://github.com/bashirmohammedatiwi-ops/gold-express.git dahab-training
cd dahab-training/deploy/training
./training.sh install training.example.com merchant.training.example.com courier.training.example.com portal.training.example.com
```

يبني النسخة في حاوية محدودة بـ4 غيغابايت ومعالجين على الأكثر، ويترك معالجاً على الأقل للتطبيقات الأخرى، ثم يملؤها ويشغلها ويطبع كلمة سر الحسابات. إذا كان المنفذ 8088 مشغولاً أضف غيره بعد الأسماء الأربعة.

بعدها أوصل خادم الويب بها. هذا كل ما يُضاف خارج المجلد، وتضيفه أنت.

**nginx:** ملف جديد في `/etc/nginx/conf.d/dahab-training.conf`، ثم `nginx -t && systemctl reload nginx`، ثم الشهادة بأمر `certbot --nginx` للأسماء الأربعة.

```nginx
server {
    listen 80;
    server_name training.example.com merchant.training.example.com courier.training.example.com portal.training.example.com;
    client_max_body_size 20m;
    location / {
        proxy_pass http://127.0.0.1:8088;
        proxy_set_header Host $http_host;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

**Caddy:** يصدر الشهادة وحده.

```caddyfile
training.example.com, merchant.training.example.com, courier.training.example.com, portal.training.example.com {
	reverse_proxy 127.0.0.1:8088
}
```

### بلا نطاق

يعمل برقم الخادم وأربعة منافذ مفتوحة في جدار الحماية:

```bash
./training.sh install 203.0.113.5:8443 203.0.113.5:8444 203.0.113.5:8445 203.0.113.5:8446
```

شهادة الرقم من Let's Encrypt [عمرها ستة أيام](https://letsencrypt.org/2026/03/11/shorter-certs-certbot)، و`certbot --nginx` لا يصدرها. تحتاج Certbot 5.4 فأحدث، ومجلداً يقرأ منه Let's Encrypt على المنفذ 80. وإذا كان الموجود أقدم فلا تحدّثه، فهو يجدد شهادات المواقع الأخرى. شغّل الأحدث من صورة `certbot/certbot` بمجلد إعداد وحده. لكن `--deploy-hook` داخل الحاوية لا يصل nginx الذي على الخادم، فالتجديد وبعده إعادة التحميل يكونان في مهمة مجدولة على الخادم نفسه.

**قبل أي إضافة** اعرف من يجيب على رقم الخادم الآن، وتأكد أن المنافذ الأربعة فارغة:

```bash
curl -I http://203.0.113.5
nginx -T | grep -n "listen\|server_name"
ss -ltn | grep -E ":(8443|8444|8445|8446)\b"
```

- **يجيب تطبيق آخر:** لا تضف `server` على المنفذ 80، لأنه يأخذ منه كل طلبات `http://203.0.113.5` فيتوقف، و`nginx -t` لا ينبه. أصدر الشهادة بـ`--webroot-path` على مجلد ذلك التطبيق إذا كان يقدم ملفات ثابتة، أو أضف إليه `location` الذي في الأسفل وحده. الاثنان يمسان ذلك التطبيق، فاسأل صاحبه أولاً.
- **لا يجيب أحد:** ضع هذا وحده في `/etc/nginx/conf.d/dahab-training.conf`، ثم `nginx -t && systemctl reload nginx`:

```nginx
server {
    listen 80;
    server_name 203.0.113.5;
    location /.well-known/acme-challenge/ { root /var/www/dahab-training; }
}
```

بعد كل تغيير أعد أمر `curl` نفسه: جواب التطبيقات الأخرى يجب أن يبقى كما كان. ثم أصدر الشهادة:

```bash
mkdir -p /var/www/dahab-training
certbot certonly --preferred-profile shortlived --webroot --webroot-path /var/www/dahab-training \
  --ip-address 203.0.113.5 --deploy-hook "nginx -t && systemctl reload nginx"
```

بعدها أضف إلى الملف نفسه `server` الذي في الأعلى، وبدل سطري `listen` و`server_name` فيه:

```nginx
    listen 8443 ssl;
    listen 8444 ssl;
    listen 8445 ssl;
    listen 8446 ssl;
    ssl_certificate /etc/letsencrypt/live/203.0.113.5/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/203.0.113.5/privkey.pem;
```

إذا توقف تجديدها توقف الدخول خلال أسبوع. تأكد أنه يعمل وحده: `systemctl list-timers | grep certbot`، ثم `certbot renew --dry-run`.

النطاق أفضل: المتصفح لا يفرق الدخول بين منافذ الرقم الواحد، فمن يدخل تطبيق المندوب يخرج من لوحة التحكم في المتصفح نفسه. افتح كل واحد منهما في متصفح أو نافذة خاصة.

## نسخة نُصبت وعُدّل ملفها باليد

النسخ حتى `b7a189a` لا تقبل رقم الخادم مع منفذ، فمن نصّبها بلا نطاق كتب ثلاثة أسماء وهمية في `.env` وعدّل أسطر `ORIGIN` في `compose.yml`. عنده لا يكفي `git pull`: يقف بـ`Your local changes … would be overwritten`، أو يقول `Already up to date` لأن نسخته من فرع قديم. ثلاثة أشياء تتغير معاً، وإلا لا يدخل أحد. الرقم هنا مثال، فضع رقم خادمك:

```bash
cp .env ../../../dahab-training.env.before
git diff compose.yml                      # اقرأه: لا يبقى منه شيء، والعناوين تنتقل إلى .env
git checkout compose.yml
git fetch --depth 1 origin main && git checkout -B main FETCH_HEAD
sed -i -e 's/^DASHBOARD=.*/DASHBOARD=203.0.113.5:8443/' \
  -e 's/^MERCHANT=.*/MERCHANT=203.0.113.5:8444/' -e 's/^COURIER=.*/COURIER=203.0.113.5:8445/' .env
./training.sh update
```

ثم في ملف nginx، في كل `server` من الثلاثة، بدّل `proxy_set_header Host` من الاسم الوهمي إلى `$http_host`، وبعدها `nginx -t && systemctl reload nginx`. من انتهاء التحديث حتى هذه الخطوة تكتب الصفحات `is not one of the addresses in .env`، فجهّز السطر قبل أن تبدأ.

لبوابة التاجر على الحاسوب أضف `PORTAL=203.0.113.5:8446` إلى `.env` قبل `update`، وافتح المنفذ 8446 في جدار الحماية، وأضف `listen` له في nginx.

الرجوع: `cp ../../../dahab-training.env.before .env`، ثم `git checkout b7a189a`، وأعد تعديل `compose.yml` وسطر nginx، ثم `./training.sh update`.

## نسخة نُصبت قبل بوابة التاجر

تعمل كما كانت بلا بوابة. لتفتحها: وجّه اسماً رابعاً إلى الخادم، وأضفه إلى خادم الويب، ثم:

```bash
echo PORTAL=portal.training.example.com >> .env
./training.sh update
```

## بوابة شركات التوصيل

لا تُفتح مع التنصيب. لتجربها: وجّه اسماً خامساً إلى الخادم، وأضفه إلى خادم الويب، ثم:

```bash
echo CARRIERS=carriers.training.example.com >> .env
./training.sh update
```

يدخلها مدير «درب النخيل» بالرقم `07829000021` ومن يعمل معه بالرقم `07829000022`.

## الدخول

الأرقام في [README الرئيسي](../../README.md)، ولكلها كلمة سر واحدة طبعها التنصيب. نسيتها؟ `./training.sh password`. الإدارة والمحاسبون ومديرو الفروع يربطون تطبيق مصادقة عند أول دخول، ويعيدون ربطه بعد كل إعادة. وما كان سيصل الهاتف برسالة، كرمز الجهاز الجديد، يظهر من «رسائل الهواتف» في الشريط الذهبي أعلى الشاشة.

كل ليلة الساعة الثالثة بتوقيت بغداد تعود البيانات إلى بدايتها، ويضيع ما أدخله المتدربون.

## الأوامر

| الأمر                                  | ما يفعله                                                              |
| ------------------------------------- | --------------------------------------------------------------------- |
| `./training.sh status`                | ما يعمل، وكم يأخذ من الذاكرة والمعالج                                 |
| `./training.sh reset`                 | يعيد البيانات إلى بدايتها الآن                                         |
| `git pull`، ثم `./training.sh update` | نسخة أحدث ببيانات جديدة، ويدخل الكل من جديد. كلمة السر لا تتغير        |
| `./training.sh password`              | كلمة سر الحسابات                                                      |
| `./training.sh remove`                | يحذفها كلها بعد أن تكتب اسمها. بعده احذف سطورها من خادم الويب والمجلد |

## ما لا تلمسه

- كل حاوية وشبكة وقرص وصورة تصنعها يبدأ اسمها بـ`dahab-training`، ولا يحذف `remove` غيرها. وتبقى الصور العامة `postgres:18` و`caddy` و`moby/buildkit`، لأن تطبيقاً آخر قد يستعملها.
- لا تفتح منفذاً للإنترنت. تسمع على `127.0.0.1` وحده، وقاعدتها وسيرفرها على شبكة بلا إنترنت، فلا تخرج منها رسالة.
- إذا ازدحم المعالج تأخذ التطبيقات الأخرى دورها قبلها. ولكل حاوية حد للذاكرة والمعالج، ومجموعها كلها لا يتجاوز 5 غيغابايت ولو امتلأت.
- كلمات السر تُولَّد على الخادم وتبقى في `.env` بجانب هذا الملف، لا يقرؤه غير صاحبه ولا يدخل المستودع.
