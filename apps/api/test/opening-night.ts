/** فرع كربلاء ينتقل من النظام القديم: ناسه، وملفاته، وخطوات ليلته. كل البيانات وهمية */
import {
  type Opening,
  type OpeningFileKind,
  type OpeningScan,
  openingTemplate,
} from "@dahab/shared";
import writeXlsxFile from "write-excel-file/node";
import { createBranchWork } from "./branch-work.ts";
import { resetMoney } from "./money.ts";
import { ORIGIN } from "./world.ts";

export type Night = Awaited<ReturnType<typeof createNight>>;
type Line = Record<string, string | number>;

/** تجار الفرع في الاختبارات */
export const SHOPS = [
  { oldNumber: "101", name: "تاجر أ", phone: "07811000001" },
  { oldNumber: "102", name: "تاجر ب", phone: "07811000002" },
  { oldNumber: "103", name: "تاجر ج", phone: "07811000003" },
];

/** دفعة صغيرة لما بعدها: تاجر أ وحده، وصندوق مطابق للدفتر */
interface Small {
  shipments?: Line[];
  dues?: Line[];
  disputes?: Line[];
  box?: { counted: number; booked: number };
  scanned?: string[];
  /** بقيت مع المندوب بعد مسحها */
  isCarried?: boolean;
}
export const LINE = { merchant: "101", oldNumber: "P-1", cash: 205_000, fee: 5_000, net: 200_000 };
const netOf = (lines: Small["dues"] = []) => lines.reduce((sum, { net }) => sum + Number(net), 0);

/** قيمة كل عمود في كل ملف، ويُكتب في الاختبار ما يهمه وحده */
const FIELDS = {
  merchants: ["oldNumber", "name", "phone", "store", "address"],
  staff: ["name", "phone", "job"],
  shipments: [
    ...["oldNumber", "merchant", "store", "phone", "name", "province", "area", "address", "cash"],
    ...[
      "fee",
      "pieces",
      "place",
      "courier",
      "direction",
      "visits",
      "returnFeeCharged",
      "createdOn",
    ],
  ],
  dues: ["merchant", "oldNumber", "reason", "day", "cash", "fee", "net", "paper"],
  disputes: ["merchant", "oldNumber", "reason", "day", "cash", "fee", "net"],
} as const satisfies Record<OpeningFileKind, readonly string[]>;

const USUAL: Record<OpeningFileKind, Line> = {
  merchants: {},
  staff: { job: "مندوب" },
  shipments: {
    ...{ phone: "07701234567", name: "أم حسين", province: "البصرة", area: "العشار" },
    ...{ address: "قرب الجسر", cash: 60_000, fee: 5_000, place: "المخزن", createdOn: "20/12/2026" },
  },
  dues: { day: "15/12/2026", paper: "7" },
  disputes: { day: "15/12/2026" },
};

export async function createNight() {
  const b = await createBranchWork();
  const { admin } = b.cookies;
  const { id: branchId } = await b.must<{ id: number }>(admin, "POST", "/api/branches", {
    ...{ code: "KRB", name: "كربلاء", governorate: "karbala", regionId: null },
    ...{ phone: null, address: null, stage: "handover" },
  });
  const add = (role: string) => b.addPerson(role, "branch", { branchId });
  const people = {
    accountant: await add("accountant"),
    manager: await add("branch_manager"),
    store: await add("operations"),
    courier: await add("courier"),
    absent: await add("courier"),
    office: await b.addPerson("accountant", "company"),
    approver: await b.addPerson("hq_admin", "company"),
  };
  const cookies = {} as Record<keyof typeof people, string>;
  for (const [name, person] of Object.entries(people)) {
    cookies[name as keyof typeof people] = await b.signIn(person);
  }

  const start = async () =>
    (await b.must<Opening>(cookies.accountant, "POST", "/api/openings", { branchId })).id;
  const fileOf = (kind: OpeningFileKind, lines: Line[]) => {
    const rows = [
      openingTemplate(kind).headers,
      ...lines.map((line) =>
        FIELDS[kind].map((field) => String({ ...USUAL[kind], ...line }[field] ?? "")),
      ),
    ];
    return writeXlsxFile(
      rows.map((cells) => cells.map((value) => ({ value, type: String }))),
    ).toBuffer();
  };
  let uploads = 0;
  const send = async (id: number, kind: OpeningFileKind, lines: Line[], by = cookies.accountant) =>
    b.app.inject({
      ...{ method: "PUT", url: `/api/openings/${id}/files/${kind}?name=x.xlsx` },
      ...{ payload: await fileOf(kind, lines), cookies: { dahab_session: by } },
      // حد الرفع لكل عنوان، والاختبارات كلها من جهاز واحد
      remoteAddress: `10.0.0.${uploads++ % 250}`,
      headers: { origin: ORIGIN, "content-type": "application/octet-stream" },
    });
  /** ورقة وقّعها التاجر في الفرع، وصورتها جسم الطلب */
  const sendPaper = (by: string, about: string, paper: string, photo?: Buffer) =>
    b.app.inject({
      ...{ method: "POST", url: `/api/${about}/paper?paper=${paper}` },
      ...{ cookies: { dahab_session: by }, headers: { origin: ORIGIN } },
      ...(photo && {
        payload: photo,
        headers: { origin: ORIGIN, "content-type": "application/octet-stream" },
      }),
    });
  const signPaper = (by: string, merchantId: number, paper: string, photo?: Buffer) =>
    sendPaper(by, `opening-statements/${merchantId}`, paper, photo);
  const upload = async (id: number, kind: OpeningFileKind, lines: Line[]): Promise<Opening> => {
    const res = await send(id, kind, lines);
    if (res.statusCode !== 200) throw new Error(res.body);
    return res.json();
  };
  const step = (
    by: keyof typeof people,
    id: number,
    path: string,
    body?: object,
    method = "POST",
  ) => b.must<Opening>(cookies[by], method, `/api/openings/${id}/${path}`, body);
  const get = (id: number, by: keyof typeof people = "approver") =>
    b.must<Opening>(cookies[by], "GET", `/api/openings/${id}`);
  const scan = (code: string, courierId: string | null = null, by = cookies.store, at = branchId) =>
    b.must<OpeningScan>(by, "POST", "/api/opening-scans", { code, courierId, branchId: at });

  /** صندوق المحاسب: يعدّه أمام موظف المخزن، والإدارة تكتب رقم الدفتر قبل أن ترى العدّ */
  const countBox = async (id: number, counted: number, booked: number) => {
    const { id: userId } = people.accountant;
    await step("accountant", id, "count", { counted });
    await step("store", id, `counts/${userId}/witness`, { counted });
    await step("office", id, `counts/${userId}/booked`, { booked }, "PUT");
  };
  /** أرقام الإدارة مطابقة للفرع، والتجار أكدوا أرصدتهم */
  const agree = async (id: number, figures: { merchants: number; held: number }) => {
    let now = await step("office", id, "figures", { ...figures, hasOwnRecords: true }, "PUT");
    for (const { merchantId, result } of now.calls) {
      if (result !== null) continue;
      const body = { result: "confirmed", note: null };
      now = await step("office", id, `calls/${merchantId}`, body, "PUT");
    }
    return now;
  };
  const sign = (id: number) => step("manager", id, "sign", { nothingOnTheWay: true });
  const approve = (id: number) => step("approver", id, "approve");

  const prepare = async ({
    shipments = [],
    dues = [LINE],
    disputes = [],
    box,
    scanned,
    isCarried,
  }: Small) => {
    const id = await start();
    await upload(id, "merchants", SHOPS);
    await upload(id, "shipments", shipments);
    if (disputes.length > 0) await upload(id, "disputes", disputes);
    await upload(id, "dues", dues);
    const { counted, booked } = box ?? { counted: 0, booked: 0 };
    await countBox(id, counted, booked);
    for (const code of scanned ?? shipments.map((one) => String(one.oldNumber)))
      await scan(code, isCarried ? people.courier.id : null);
    return id;
  };
  const open = async (small: Small): Promise<number> => {
    const id = await prepare(small);
    const merchants = netOf(small.dues ?? [LINE]);
    const booked = small.box?.booked ?? 0;
    await agree(id, { merchants: merchants + netOf(small.disputes), held: merchants - booked });
    await sign(id);
    await approve(id);
    return id;
  };
  /** كأن الفرع لم ينتقل بعد */
  const startOver = async (stage = "handover") => {
    await resetMoney(b);
    // الأرصدة صُفّرت والقيود باقية، فيبدأ الفحص الليلي من هنا
    await b.owner.query(`insert into account_checkpoints (account_id, balance, last_entry_id)
      select id, 0, (select coalesce(max(id), 0) from ledger_entries) from accounts
      on conflict (account_id) do update set balance = 0, last_entry_id = excluded.last_entry_id`);
    await b.owner.query(`update openings set status = 'cancelled', cancelled_at = now()`);
    await b.owner.query("update branches set stage = $2 where id = $1", [branchId, stage]);
  };

  /** دفتر الفرع كما يقرؤه الناس */
  const ledgerOf = async (
    kind: string,
    owner: Partial<Record<"user" | "merchant", number | string>> = {},
  ) => {
    const { rows } = await b.owner.query(
      `select coalesce(sum(balance), 0)::int as sum from accounts where kind = $1
         and ($2::uuid is null or user_id = $2) and ($3::int is null or merchant_id = $3)
         and (branch_id is null or branch_id = $4)`,
      [kind, owner.user ?? null, owner.merchant ?? null, branchId],
    );
    return Number(rows[0].sum);
  };
  const merchantAt = async (oldNumber: string): Promise<number> =>
    (await b.owner.query("select id from merchants where old_number = $1", [oldNumber])).rows[0]
      ?.id;

  return {
    ...{ b, branchId, people, cookies, start, send, upload, step, get, scan },
    ...{
      countBox,
      agree,
      sign,
      approve,
      prepare,
      open,
      startOver,
      ledgerOf,
      merchantAt,
      sendPaper,
      signPaper,
    },
  };
}
