/** صفحة الزبون: يفتحها آلاف معاً من روابط مختلفة في صباح التوزيع */
import { randomInt } from "node:crypto";
import { app, OPEN, owner, record, timed } from "./harness.ts";

const ROUNDS = 40;
const TOGETHER = 50;
/** أولها على سيرفر أقلع الآن ولم تُحفظ خطط استعلاماته بعد */
const WAVES = 5;

export async function measureTracking() {
  const linksOf = async (status: string) => {
    const { rows } = await owner.query<{ url: string }>(
      `select '/api/track/' || tracking_token as url from shipments
       where status = $1 and length(tracking_token) > 20 order by id desc offset $2 limit $3`,
      [status, randomInt(500), ROUNDS],
    );
    return rows.map(({ url }) => url);
  };
  const open = async (url: string) => {
    const answer = await app.inject({ method: "GET", url });
    if (answer.statusCode !== 200) throw new Error(`${url}: ${answer.body}`);
  };
  for (const [name, status] of [
    ["في الطريق إلى الزبون", "out_for_delivery"],
    ["بعد التسليم", "delivered"],
  ] as const) {
    const times: number[] = [];
    for (const url of await linksOf(status)) times.push(await timed(() => open(url)));
    record(`صفحة الزبون: ${name}`, OPEN, times);
  }
  const links = await linksOf("out_for_delivery");
  const together = Array.from({ length: TOGETHER }, (_, i) => links[i % links.length] ?? "");
  const times: number[] = [];
  for (let wave = 0; wave < WAVES; wave++) {
    times.push(...(await Promise.all(together.map((url) => timed(() => open(url))))));
  }
  record(`صفحة الزبون: ${TOGETHER} في اللحظة نفسها`, OPEN, times);
}
