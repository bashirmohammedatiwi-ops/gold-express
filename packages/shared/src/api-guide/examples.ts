/** أمثلة تُنسخ وتعمل كما هي: `public-api/docs.test.ts` في السيرفر يشغّلها */
export const EXAMPLE_LANGUAGES = { php: "PHP", js: "JavaScript", python: "Python" } as const;
export type ExampleLanguage = keyof typeof EXAMPLE_LANGUAGES;
export const EXAMPLE_LANGUAGE_CODES = Object.keys(EXAMPLE_LANGUAGES) as ExampleLanguage[];

/** قبل DAHAB_URL و DAHAB_KEY من إعدادات السيرفر، فلا يُكتب المفتاح في الكود */
export const CREATE_EXAMPLE: Record<ExampleLanguage, string> = {
  php: `<?php
$order = [
    'reference' => '1001',
    'name' => 'مريم حسن',
    'phone' => '07701234567',
    'province' => 'البصرة',
    'area' => 'العشار',
    'address' => 'العشار، قرب جامع الرشيد',
    'cod_amount' => 45000,
];
$request = curl_init(getenv('DAHAB_URL') . '/v1/shipments');
curl_setopt_array($request, [
    CURLOPT_POST => true,
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_TIMEOUT => 20,
    CURLOPT_HTTPHEADER => [
        'Authorization: Bearer ' . getenv('DAHAB_KEY'),
        'Content-Type: application/json',
    ],
    CURLOPT_POSTFIELDS => json_encode($order),
]);
$answer = json_decode(curl_exec($request), true);
if (curl_getinfo($request, CURLINFO_RESPONSE_CODE) >= 400) {
    exit($answer['error']['code'] . ': ' . $answer['error']['message']);
}
echo $answer['number'];
`,
  js: `const order = {
  reference: "1001",
  name: "مريم حسن",
  phone: "07701234567",
  province: "البصرة",
  area: "العشار",
  address: "العشار، قرب جامع الرشيد",
  cod_amount: 45000,
};
const response = await fetch(\`\${process.env.DAHAB_URL}/v1/shipments\`, {
  method: "POST",
  headers: {
    Authorization: \`Bearer \${process.env.DAHAB_KEY}\`,
    "Content-Type": "application/json",
  },
  body: JSON.stringify(order),
  signal: AbortSignal.timeout(20_000),
});
const answer = await response.json();
if (!response.ok) throw new Error(\`\${answer.error.code}: \${answer.error.message}\`);
console.log(answer.number);
`,
  python: `import json, os, urllib.error, urllib.request

order = {
    "reference": "1001",
    "name": "مريم حسن",
    "phone": "07701234567",
    "province": "البصرة",
    "area": "العشار",
    "address": "العشار، قرب جامع الرشيد",
    "cod_amount": 45000,
}
request = urllib.request.Request(
    os.environ["DAHAB_URL"] + "/v1/shipments",
    data=json.dumps(order).encode(),
    headers={
        "Authorization": "Bearer " + os.environ["DAHAB_KEY"],
        "Content-Type": "application/json",
    },
)
try:
    with urllib.request.urlopen(request, timeout=20) as response:
        print(json.load(response)["number"])
except urllib.error.HTTPError as error:
    problem = json.load(error)["error"]
    raise SystemExit(problem["code"] + ": " + problem["message"])
`,
};

/** دالة تفحص التوقيع على الجسم كما وصل، قبل أن يُقرأ JSON */
export const VERIFY_EXAMPLE: Record<ExampleLanguage, string> = {
  php: `<?php
function isFromDahab(string $body, array $headers, string $secret): bool
{
    $time = $headers['webhook-timestamp'];
    if (abs(time() - (int) $time) > 300) {
        return false;
    }
    $key = base64_decode(substr($secret, strlen('whsec_')));
    $signed = $headers['webhook-id'] . '.' . $time . '.' . $body;
    $expected = 'v1,' . base64_encode(hash_hmac('sha256', $signed, $key, true));
    foreach (explode(' ', $headers['webhook-signature']) as $signature) {
        if (hash_equals($expected, $signature)) {
            return true;
        }
    }
    return false;
}
`,
  js: `import { createHmac, timingSafeEqual } from "node:crypto";

export function isFromDahab(body, headers, secret) {
  const time = headers["webhook-timestamp"];
  if (Math.abs(Date.now() / 1000 - Number(time)) > 300) return false;
  const key = Buffer.from(secret.slice("whsec_".length), "base64");
  const signed = \`\${headers["webhook-id"]}.\${time}.\${body}\`;
  const expected = Buffer.from("v1," + createHmac("sha256", key).update(signed).digest("base64"));
  return headers["webhook-signature"].split(" ").some((one) => {
    const signature = Buffer.from(one);
    return signature.length === expected.length && timingSafeEqual(signature, expected);
  });
}
`,
  python: `import base64, hashlib, hmac, time

def is_from_dahab(body: bytes, headers: dict, secret: str) -> bool:
    sent_at = headers["webhook-timestamp"]
    if abs(time.time() - int(sent_at)) > 300:
        return False
    key = base64.b64decode(secret.removeprefix("whsec_"))
    signed = f"{headers['webhook-id']}.{sent_at}.".encode() + body
    digest = hmac.new(key, signed, hashlib.sha256).digest()
    expected = "v1," + base64.b64encode(digest).decode()
    return any(
        hmac.compare_digest(expected, one)
        for one in headers["webhook-signature"].split(" ")
    )
`,
};
