# تنصيب نسخة التدريب

النظام كله ببيانات وهمية: لوحة التحكم والسيرفر وقاعدته، وتطبيق التاجر وتطبيق المندوب يُفتحان من المتصفح. تعمل داخل Docker بجانب تطبيقات أخرى على الخادم نفسه. **لا تُدخل فيها بيانات حقيقية:** رموز الدخول فيها تظهر لكل من يفتح العنوان.

## ما تحتاجه

- خادم x86_64 فيه Docker مع Compose وBuildx، و`git` و`openssl`.
- وقت البناء: 4.5 غيغابايت ذاكرة فارغة و17 غيغابايت قرص. وبعده تكفيها ذاكرة 2 غيغابايت وقرص 6. والبناء يأخذ نحو عشر دقائق. التنصيب يفحص هذا قبل أن يبدأ.
- ثلاثة أسماء تشير إلى الخادم، مثل `training.example.com` و`merchant.training.example.com` و`courier.training.example.com`. ثلاثة وليس واحداً، فلا يخلط المتصفح دخول الموظف ودخول التاجر.
- خادم ويب يعمل أصلاً (nginx أو Caddy)، وهو من يحمل شهادة HTTPS. بلا HTTPS لا يعمل الدخول ولا الكاميرا.

## التنصيب

خذ نسخة كاملة من الخادم (snapshot) من لوحة الشركة المستضيفة أولاً. ثم:

```bash
git clone --depth 1 --branch step-7-opening https://github.com/bashirmohammedatiwi-ops/gold-express.git dahab-training
cd dahab-training/deploy/training
./training.sh install training.example.com merchant.training.example.com courier.training.example.com
```

يبني النسخة في حاوية محدودة بمعالجين و4 غيغابايت، فلا تتوقف التطبيقات الأخرى، ثم يملؤها ويشغلها ويطبع كلمة سر الحسابات. إذا كان المنفذ 8088 مشغولاً أضف غيره بعد الأسماء الثلاثة.

بعدها أوصل خادم الويب بها. هذا كل ما يُضاف خارج المجلد، وتضيفه أنت.

**nginx:** ملف جديد في `/etc/nginx/conf.d/dahab-training.conf`، ثم `nginx -t && systemctl reload nginx`، ثم الشهادة بأمر `certbot --nginx` للأسماء الثلاثة.

```nginx
server {
    listen 80;
    server_name training.example.com merchant.training.example.com courier.training.example.com;
    client_max_body_size 20m;
    location / {
        proxy_pass http://127.0.0.1:8088;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

**Caddy:** يصدر الشهادة وحده.

```caddyfile
training.example.com, merchant.training.example.com, courier.training.example.com {
	reverse_proxy 127.0.0.1:8088
}
```

## الدخول

الأرقام في [README الرئيسي](../../README.md)، ولكلها كلمة سر واحدة طبعها التنصيب. نسيتها؟ `./training.sh password`. الإدارة والمحاسبون ومديرو الفروع يربطون تطبيق مصادقة عند أول دخول، ويعيدون ربطه بعد كل إعادة. وما كان سيصل الهاتف برسالة، كرمز الجهاز الجديد، يظهر من «رسائل الهواتف» في الشريط الذهبي أعلى الشاشة.

كل ليلة الساعة الثالثة بتوقيت بغداد تعود البيانات إلى بدايتها، ويضيع ما أدخله المتدربون.

## الأوامر

| الأمر                                  | ما يفعله                                                              |
| ------------------------------------- | --------------------------------------------------------------------- |
| `./training.sh status`                | ما يعمل، وكم يأخذ من الذاكرة والمعالج                                 |
| `./training.sh reset`                 | يعيد البيانات إلى بدايتها الآن                                         |
| `git pull`، ثم `./training.sh update` | نسخة أحدث ببيانات جديدة. كلمة السر لا تتغير                            |
| `./training.sh password`              | كلمة سر الحسابات                                                      |
| `./training.sh remove`                | يحذفها كلها بعد أن تكتب اسمها. بعده احذف سطورها من خادم الويب والمجلد |

## ما لا تلمسه

- كل حاوية وشبكة وقرص وصورة تصنعها يبدأ اسمها بـ`dahab-training`، ولا يحذف `remove` غيرها. وتبقى الصور العامة `postgres:18` و`caddy` و`moby/buildkit`، لأن تطبيقاً آخر قد يستعملها.
- لا تفتح منفذاً للإنترنت. تسمع على `127.0.0.1` وحده، وقاعدتها وسيرفرها على شبكة بلا إنترنت، فلا تخرج منها رسالة.
- لكل حاوية حد للذاكرة والمعالج، ومجموعها كلها لا يتجاوز 5 غيغابايت ولو امتلأت.
- كلمات السر تُولَّد على الخادم وتبقى في `.env` بجانب هذا الملف، لا يقرؤه غير صاحبه ولا يدخل المستودع.
