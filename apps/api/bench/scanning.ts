import { call, owner, record, signIn, timed } from "./harness.ts";

/** موظفون يمسحون معاً: 50 مسحة في الثانية، ضعف معدل 150,000 شحنة في اليوم */
const SCANNERS = 50;
const SCANS_EACH = 15;
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** موظف في كل فرع، وكل منهم يمسح شحنة في الثانية. كل شحنة تُمسح مرة، لأن العملية تنقلها */
export async function measureScanning() {
  const scans: number[] = [];
  const scanners: { cookie: string; url: string; numbers: string[] }[] = [];
  for (let branchId = 1; branchId <= SCANNERS; branchId++) {
    // في آخر النهار لا يبقى جديد ينتظر الإدخال، فنعيد إلى أصحابها بعض ما في المخزن
    const { rows } = await owner.query<{ number: string }>(
      `update shipments set status = 'new', holder_type = 'merchant', holder_user_id = null
     where id in (select id from shipments
       where current_branch_id = $1 and origin_branch_id = $1 and status = 'at_warehouse' limit $2)
     returning number`,
      [branchId, SCANS_EACH],
    );
    const cookie = await signIn(`role = 'operations' and branch_id = ${branchId}`);
    const session = await call(cookie, "POST", "/api/scan-sessions", { kind: "receive", branchId });
    const url = `/api/scan-sessions/${session.json().id}/scans`;
    scanners.push({ cookie, url, numbers: rows.map(({ number }) => number) });
  }
  await Promise.all(
    scanners.map(async ({ cookie, url, numbers }) => {
      await pause(Math.random() * 1000);
      for (const number of numbers) {
        const body = { requestId: crypto.randomUUID(), code: number };
        const took = await timed(async () => {
          const { scan } = (await call(cookie, "POST", url, body)).json();
          if (!scan.ok) throw new Error(`${number}: ${scan.message}`);
        });
        scans.push(took);
        await pause(1000 - took);
      }
    }),
  );
  record(`مسح ${scans.length} شحنة، ${SCANNERS} موظفاً معاً`, 200, scans);
}
