import { Client } from "pg";

/** رقم يفتح نسخة ثانية بجانب الأولى: منافذها وقاعدتها وحدها، فتعمل مجموعتان معاً */
export const slot = Number(process.env.E2E_SLOT ?? 0);
const database = slot ? `dahab_e2e_${slot}` : "dahab_e2e";
const base = process.env.TEST_OWNER_URL ?? "postgres://postgres:devpass@localhost:5432/postgres";
const at = (user: string, password: string, path: string) => {
  const url = new URL(base);
  Object.assign(url, { username: user, password, pathname: path });
  return url.href;
};
const { username, password } = new URL(base);

export const ownerUrl = at(username, password, `/${database}`);
export const appUrl = at("dahab_app", "devapp", `/${database}`);

export async function createDatabase() {
  const client = new Client({ connectionString: at(username, password, "/postgres") });
  await client.connect();
  try {
    await client.query(`drop database if exists ${database} with (force)`);
    await client.query(`create database ${database}`);
  } finally {
    await client.end();
  }
}

/** ملفات المتصفح تتشارك الجلسات. يبدأ كل ملف عدّه في قاعدة التجربة وحدها. */
export async function resetRequestCounts() {
  const client = new Client({ connectionString: ownerUrl });
  await client.connect();
  try {
    await client.query("delete from rate_counters");
  } finally {
    await client.end();
  }
}
