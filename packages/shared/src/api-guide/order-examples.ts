/** أمثلة الطلب في عدة طرود والمتجر والموقع. `public-api/docs.test.ts` يرسلها كما هي */
import type { ExampleLanguage } from "./examples.ts";

export const ORDER_EXAMPLE: Record<ExampleLanguage, string> = {
  php: `<?php
$order = [
    'reference' => '1002',
    'name' => 'مريم حسن',
    'phone' => '07701234567',
    'province' => 'البصرة',
    'area' => 'العشار',
    'address' => 'العشار، قرب جامع الرشيد',
    'parcels' => [
        ['cod_amount' => 90000, 'description' => 'خزانة'],
        ['cod_amount' => 0, 'declared_value' => 40000, 'description' => 'أبواب الخزانة'],
    ],
];
$request = curl_init(getenv('DAHAB_URL') . '/v1/orders');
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
foreach ($answer['parcels'] as $parcel) {
    echo $parcel['order']['parcel'] . ' ' . $parcel['number'] . "\\n";
}
`,
  js: `const order = {
  reference: "1002",
  name: "مريم حسن",
  phone: "07701234567",
  province: "البصرة",
  area: "العشار",
  address: "العشار، قرب جامع الرشيد",
  parcels: [
    { cod_amount: 90000, description: "خزانة" },
    { cod_amount: 0, declared_value: 40000, description: "أبواب الخزانة" },
  ],
};
const response = await fetch(\`\${process.env.DAHAB_URL}/v1/orders\`, {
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
for (const { number, order: place } of answer.parcels) console.log(place.parcel, number);
`,
  python: `import json, os, urllib.error, urllib.request

order = {
    "reference": "1002",
    "name": "مريم حسن",
    "phone": "07701234567",
    "province": "البصرة",
    "area": "العشار",
    "address": "العشار، قرب جامع الرشيد",
    "parcels": [
        {"cod_amount": 90000, "description": "خزانة"},
        {"cod_amount": 0, "declared_value": 40000, "description": "أبواب الخزانة"},
    ],
}
request = urllib.request.Request(
    os.environ["DAHAB_URL"] + "/v1/orders",
    data=json.dumps(order).encode(),
    headers={
        "Authorization": "Bearer " + os.environ["DAHAB_KEY"],
        "Content-Type": "application/json",
    },
)
try:
    with urllib.request.urlopen(request, timeout=20) as response:
        for parcel in json.load(response)["parcels"]:
            print(parcel["order"]["parcel"], parcel["number"])
except urllib.error.HTTPError as error:
    problem = json.load(error)["error"]
    raise SystemExit(problem["code"] + ": " + problem["message"])
`,
};

export const LOCATION_EXAMPLE = { location: { lat: 30.5085, lng: 47.7804 } };
export const STORE_EXAMPLE = { name: "فرع المنصور", address: "شارع 14 رمضان، قرب الساعة" };
