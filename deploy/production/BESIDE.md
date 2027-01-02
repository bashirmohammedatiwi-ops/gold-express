# النظام الحقيقي بجانب تطبيقات أخرى

للتجربة قبل استئجار الخوادم: النظام كله كما سيعمل، بقاعدة فارغة وبيانات لا ترجع كل ليلة، على خادم فيه تطبيقات أخرى وأمامها nginx. الحزمة هي [الحزمة نفسها](README.md)، وسطر `BESIDE` في `.env` يغيّر ثلاثة أشياء:

- لا يأخذ المنفذين 80 و443. يسمع داخل الخادم وحده، ويصل إليه nginx الموجود.
- لكل حاوية حد للذاكرة، ومجموعها 4.7 غيغابايت ولو امتلأت، وتأخذ فارغة نحو غيغابايت. وإذا ازدحم المعالج تسبقه التطبيقات الأخرى.
- تبقى النسخ الاحتياطية على الخادم نفسه حتى يُكتب مخزن خارجي. **ترجع من خطأ، ولا تنجو إذا ضاع الخادم.**

`203.0.113.5` هنا مثال، فضع مكانه رقم الخادم. ولا تكتب الرقم الحقيقي في المستودع.

## 1. انظر ولا تغيّر

```bash
nproc; free -m; df -h /                                  # معالجان، و3500 ميغابايت متاحة وقت البناء، و17 غيغابايت قرص
docker --version; docker compose version; docker buildx version; git --version; openssl version
ss -ltn | grep -E ":(8090|8443|8444|8445|8446)\b"        # 8090 يجب أن يكون شاغراً
ls /etc/nginx/conf.d /etc/nginx/sites-enabled; nginx -T 2>/dev/null | grep -nE "# configuration file|listen|server_name"
ufw status 2>/dev/null | head -20
```

سجّل حال التطبيقات الأخرى، وتقارن به في الآخر:

```bash
state() {
  docker ps --all --quiet --no-trunc | xargs docker inspect \
    --format '{{.Name}} {{.State.Status}} {{.State.StartedAt}} {{.RestartCount}}' | grep -v '^/dahab' | sort
  for site in $(nginx -T 2>/dev/null | sed -n 's/^ *server_name \(.*\);/\1/p' | tr ' ' '\n' | grep '\.' | sort -u); do
    echo "$site $(curl --silent --output /dev/null --max-time 10 --write-out '%{http_code}' "https://$site/")"
  done
  curl --silent --output /dev/null --max-time 10 --write-out 'the bare address %{http_code}\n' http://203.0.113.5/
}
state >/root/dahab-others.before; cat /root/dahab-others.before
```

إذا كان شيء منها متوقفاً الآن فاكتبه، حتى لا يُحسب علينا.

## 2. أوقف نسخة التدريب، ولا تحذفها

تأخذ منافذها النسخة الجديدة، وذاكرتها يحتاجها البناء.

```bash
docker ps --quiet --filter label=com.docker.compose.project=dahab-training | xargs --no-run-if-empty docker stop
free -m                                                  # available يجب أن يكون 3500 فأكثر
```

تبقى واقفة ولو أعاد الخادم تشغيل نفسه. رجوعها في [الرجوع](#الرجوع).

## 3. نصّب

```bash
git clone https://github.com/bashirmohammedatiwi-ops/gold-express.git /root/dahab
cd /root/dahab/deploy/production
cp settings.example .env
sed -i -e 's/^BESIDE=.*/BESIDE=8090/' \
  -e 's/^DASHBOARD=.*/DASHBOARD=203.0.113.5:8443/' -e 's/^MERCHANT=.*/MERCHANT=203.0.113.5:8444/' \
  -e 's/^COURIER=.*/COURIER=203.0.113.5:8445/' -e 's/^PORTAL=.*/PORTAL=203.0.113.5:8446/' \
  -e 's/^SIGN_IN_CODES=.*/SIGN_IN_CODES=off/' .env
./production.sh install
```

يأخذ نحو عشر دقائق، وقد يأخذ ضعفها إذا كان الخادم مشغولاً: البناء يأخذ معالجاً واحداً ويترك الآخر. إذا وقف في وسطه فأعد الأمر نفسه. أسطر `BACKUP_*` تبقى فارغة في هذه التجربة.

## 4. أوصل nginx

ملفنا وحده. لا تلمس ملف تطبيق آخر. إذا كان لنسخة التدريب ملف يسمع على هذه المنافذ فخذ منه سطري الشهادة، وانظر ما فيه غيرها:

```bash
grep -lE "listen +(8443|8444|8445)" /etc/nginx/conf.d/* /etc/nginx/sites-enabled/* 2>/dev/null
grep -hE "ssl_certificate" THE_FILE                      # انسخ السطرين
grep -nE "listen|server_name|proxy_pass|acme" THE_FILE   # كل ما فيه لنسخة التدريب وحدها؟
```

- **فيه موقع لتطبيق آخر:** لا تحرك الملف. احذف منه `server` نسخة التدريب وحده، بعد أن تنسخ الملف إلى `/root/dahab-training.nginx.before`.
- **كله لنا:** أخرجه بـ`mv THE_FILE /root/dahab-training.nginx.before`.
- **فيه `server` على المنفذ 80 وفيه `acme-challenge`:** هذا يجدد شهادة الرقم، وبدونه تنتهي بعد ستة أيام بلا إنذار وتقف العناوين كلها. انسخه كما هو إلى آخر `dahab.conf` الذي بعد هذا. وإذا كان سطر `acme-challenge` في ملف تطبيق آخر فاتركه مكانه.

ثم `/etc/nginx/conf.d/dahab.conf`:

```nginx dahab.conf
server {
    listen 8443 ssl;
    listen 8444 ssl;
    listen 8445 ssl;
    listen 8446 ssl;
    ssl_certificate /etc/letsencrypt/live/203.0.113.5/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/203.0.113.5/privkey.pem;
    client_max_body_size 20m;
    location / {
        proxy_pass http://127.0.0.1:8090;
        # العنوان مع منفذه كما كُتب. به يُعرف أي تطبيق من الأربعة
        proxy_set_header Host $http_host;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 300s;
    }
}
```

```bash
nginx -t && systemctl reload nginx                       # reload لا restart: لا تنقطع المواقع الأخرى
```

- **إذا فشل `nginx -t`** فأخرج ملفنا وأرجع القديم قبل أي شيء آخر.
- **المنفذ 8446 جديد.** إذا كان جدار الحماية يمنعه فلا تفتحه بنفسك، واسأل صاحب الخادم. تعمل الثلاثة الأخرى بدونه.
- **شهادة الرقم عمرها ستة أيام**، وتجددها مهمة على الخادم نفسه بعدها `nginx -t && systemctl reload nginx`. تأكد أنها تعمل وأن التاريخ بعد أكثر من يومين:

```bash
systemctl list-timers | grep -iE "dahab|certbot"
openssl s_client -connect 127.0.0.1:8443 </dev/null 2>/dev/null | openssl x509 -noout -enddate
# طريق التجديد ما زال مفتوحاً: يرجع ok. والمجلد هو الذي في سطر acme-challenge
mkdir -p /var/www/dahab-training/.well-known/acme-challenge
echo ok >/var/www/dahab-training/.well-known/acme-challenge/dahab-check
curl --silent http://203.0.113.5/.well-known/acme-challenge/dahab-check
rm /var/www/dahab-training/.well-known/acme-challenge/dahab-check
```

إذا لم تكن للرقم شهادة بعد، فطريقتها في [دليل التدريب](../training/README.md#بلا-نطاق).

## 5. افتحه

1. انسخ `.env` إلى مدير كلمات سر. فيه ما يفتح النسخ والأسرار، ولا نسخة منه في مكان آخر.
2. `./production.sh admin "الاسم الكامل" 07701234567` يطبع كلمة السر المؤقتة لأول مدير مرة واحدة. أعطها لصاحبها وحده.
3. `./production.sh backup` ثم `./production.sh restore-test`، وينتهي الثاني بـ`restore test passed`.
4. افتح العناوين الأربعة من هاتف خارج الخادم.
5. قارن التطبيقات الأخرى بما سجلته. لا سطر يعني لم يتغير شيء:

```bash
state >/root/dahab-others.after; diff /root/dahab-others.before /root/dahab-others.after
```

المتصفح لا يفرق الدخول بين منافذ الرقم الواحد، فافتح تطبيق المندوب في نافذة خاصة إذا كانت اللوحة مفتوحة في المتصفح نفسه. تطبيق الهاتف المثبت لا يتأثر.

## كل يوم

أوامر [README](README.md#كل-يوم) نفسها، ومعها:

| الأمر                     | ما يفعله                                                                                  |
| ------------------------ | ----------------------------------------------------------------------------------------- |
| `./production.sh status` | ما يعمل، وكم يأخذ من الذاكرة والمعالج، والنسخ المحفوظة وأين هي                            |
| `./production.sh stop`   | يوقفه كله ويترك البيانات. إذا ضايق تطبيقاً آخر فهذا أول ما يُفعل                            |
| `./production.sh start`  | يعيده                                                                                     |
| `./production.sh remove` | يحذفه كله بعد أن تكتب اسمه `dahab`، ومعه قاعدته وصوره ونسخه التي هنا. لا يلمس غيره ولا يرجع |

- **تحديث وقف بـ`building needs … of free memory`:** `./production.sh stop`، ثم `update`. يقف العمل وقت البناء.
- **رموز الدخول مطفأة** بسطر `SIGN_IN_CODES=off`. لترجع: اكتب `on`، ثم `./production.sh update`.
- **رجوع إلى دقيقة قبل خطأ** يعمل من النسخ التي هنا، كما في [README](README.md#خطأ-مسح-بيانات).

## الرجوع

يرجع الخادم إلى ما كان عليه قبلنا، وتبقى بيانات التجربة محفوظة:

```bash
cd /root/dahab/deploy/production && ./production.sh stop
mv /etc/nginx/conf.d/dahab.conf /root/dahab.nginx.before
mv /root/dahab-training.nginx.before THE_FILE            # مكانه الأول، ومعه طريق تجديد الشهادة
docker ps --all --quiet --filter label=com.docker.compose.project=dahab-training | xargs --no-run-if-empty docker start
nginx -t && systemctl reload nginx
```

## الانتقال إلى الخادم المستأجر

1. افتح مخزناً عند شركة غير المستضيفة، واكتب أسطر `BACKUP_*` الخمسة في `.env`. ثم `./production.sh update` و`./production.sh backup` و`./production.sh restore-test`. من هنا تنجو النسخ إذا ضاع الخادم.
2. على هذا الخادم، بعد آخر عمل: `./production.sh stop`. **لا يعمل الاثنان معاً على مخزن واحد، وإلا فسدت النسخ.**
3. على الخادم الجديد: `git clone`، وضع `.env` نفسه، وأفرغ `BESIDE=`، واكتب الأسماء الأربعة الجديدة بلا منافذ، ثم `./production.sh restore`. ترجع القاعدة والصور إلى آخر دقيقة قبل الإيقاف.
4. تطبيقا الهاتف يُبنيان ويُوقَّعان بالعنوانين الجديدين.

`./try-beside.sh` يعيد هذا كله على جهاز فارغ، من التنصيب إلى الخادم المستأجر، ويعمل على GitHub مع كل تغيير في `deploy`.
