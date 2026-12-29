/** ما تأخذه السيرفرات والقاعدة وهي تعمل: ذاكرة كل سيرفر، واتصالاته، وكم كبر كل جدول */
import { readFile } from "node:fs/promises";
import { loadavg } from "node:os";
import { setTimeout as pause } from "node:timers/promises";
import { owner } from "../harness.ts";
import { SERVER_NAME, type Servers } from "./servers.ts";

const EVERY = 10_000;
/** ثوانٍ بلا عمل، ومتى نبدأ ولو لم تهدأ */
const CALM_LOOKS = 20;
const CALM_WITHIN = 10 * 60_000;
const MB = 1024 * 1024;

interface Sample {
  minute: number;
  /** ميغابايت لكل سيرفر */
  memory: number[];
  connections: number;
  working: number;
  load: number;
}
interface Size {
  name: string;
  bytes: number;
  rows: number;
}

/** ثواني المعالج التي أخذها برنامج منذ بدأ. لا تتغير إذا زاحمه غيره على الجهاز، فبها يُختار حجم الخادم */
async function secondsOf(pid: number): Promise<number> {
  const stat = await readFile(`/proc/${pid}/stat`, "utf8").catch(() => "");
  // بعد اسم البرنامج، وقد يكون فيه فراغ. الوقت بجزء من مئة من الثانية
  const parts = stat.slice(stat.lastIndexOf(")") + 2).split(" ");
  return (Number(parts[11] ?? 0) + Number(parts[12] ?? 0)) / 100;
}

/** من نظام التشغيل نفسه، فيدخل فيها ما لا تراه Node */
async function memoryOf(pid: number): Promise<number> {
  const status = await readFile(`/proc/${pid}/status`, "utf8").catch(() => "");
  return Math.round(Number(/VmRSS:\s+(\d+)/.exec(status)?.[1] ?? 0) / 1024);
}

export class Watch {
  readonly #servers: Servers;
  readonly #samples: Sample[] = [];
  #timer: NodeJS.Timeout | undefined;
  #startedAt = 0;

  constructor(servers: Servers) {
    this.#servers = servers;
  }

  /** مهام الخلفية تلحق أولاً ما فاتها منذ مُلئت القاعدة، وليس هذا من عمل اليوم */
  async calm(): Promise<void> {
    const from = performance.now();
    for (let quiet = 0; quiet < CALM_LOOKS; ) {
      await pause(1000);
      const { working } = await this.#connections();
      quiet = working === 0 ? quiet + 1 : 0;
      if (performance.now() - from > CALM_WITHIN) break;
    }
    console.error(`هدأت مهام الخلفية بعد ${Math.round((performance.now() - from) / 1000)} ثانية`);
  }

  async #connections(): Promise<{ all: number; working: number }> {
    const { rows } = await owner.query<{ all: number; working: number }>(
      `select count(*)::int as all, count(*) filter (where state <> 'idle')::int as working
       from pg_stat_activity where datname = current_database() and usename = 'dahab_app'
         and application_name = $1`,
      [SERVER_NAME],
    );
    return rows[0] ?? { all: 0, working: 0 };
  }

  /** ما أخذه السيرفران، وما أخذته القاعدة لهما. اتصالاتهما تبقى مفتوحة، فلكل منها برنامج واحد */
  async work(): Promise<{ servers: number; database: number }> {
    const { rows } = await owner.query<{ pid: number }>(
      `select pid from pg_stat_activity where datname = current_database()
         and application_name = $1`,
      [SERVER_NAME],
    );
    const all = async (pids: number[]) =>
      (await Promise.all(pids.map(secondsOf))).reduce((sum, one) => sum + one, 0);
    return {
      servers: await all(this.#servers.pids()),
      database: await all(rows.map(({ pid }) => pid)),
    };
  }

  start(): void {
    this.#startedAt = performance.now();
    this.#timer = setInterval(() => void this.look(), EVERY);
  }

  async look(): Promise<void> {
    const minute = (performance.now() - this.#startedAt) / 60_000;
    const { all, working } = await this.#connections();
    this.#samples.push({
      ...{ minute, load: Math.round(loadavg()[0] ?? 0) },
      memory: await Promise.all(this.#servers.pids().map(memoryOf)),
      ...{ connections: all, working },
    });
  }

  stop(): void {
    clearInterval(this.#timer);
  }

  /** سطر كل عُشر من المدة، ومعه الأعلى فيه */
  print(): void {
    console.log("\n| الدقيقة | ذاكرة السيرفرين (م.ب) | الاتصالات | العاملة منها | حمل الجهاز |");
    console.log("|---|---|---|---|---|");
    const each = Math.max(1, Math.ceil(this.#samples.length / 10));
    for (let at = 0; at < this.#samples.length; at += each) {
      const part = this.#samples.slice(at, at + each);
      const most = (of: (sample: Sample) => number) => Math.max(...part.map(of));
      const memory = part[0]?.memory.map((_, server) => most((s) => s.memory[server] ?? 0));
      console.log(
        `| ${most((s) => s.minute).toFixed(1)} | ${memory?.join(" و")} | ${most((s) => s.connections)} | ${most((s) => s.working)} | ${most((s) => s.load)} |`,
      );
    }
  }
}
/** حجم كل جدول بفهارسه، وكم صفاً كُتب فيه. أجزاء الجدول الواحد معاً */
export async function sizes(): Promise<Size[]> {
  await owner.query("select pg_stat_force_next_flush()");
  const { rows } = await owner.query<Size>(
    `select coalesce(pg_partition_root(c.oid), c.oid)::regclass::text as name,
       sum(pg_total_relation_size(c.oid))::float as bytes,
       coalesce(sum(s.n_tup_ins), 0)::float as rows
     from pg_class c left join pg_stat_user_tables s on s.relid = c.oid
     where c.relkind = 'r' and c.relnamespace = 'public'::regnamespace group by 1`,
  );
  return rows;
}

/** كم يكبر كل جدول في يوم عمل كامل، قياساً على ما أُدخل من شحنات في مدة القياس */
export function printGrowth(before: Size[], after: Size[], share: number): void {
  const grown = after
    .map(({ name, bytes, rows }) => {
      const old = before.find((one) => one.name === name);
      return { name, bytes: bytes - (old?.bytes ?? 0), rows: rows - (old?.rows ?? 0) };
    })
    // ما لا يُضاف إليه صف يكبر حتى يمر عليه التنظيف، ثم يعيد استعمال مكانه
    .filter(({ rows }) => rows > 0)
    .toSorted((a, b) => b.bytes - a.bytes);
  const day = (count: number) => Math.round(count * share);
  console.log("\n| الجدول | صفوف في اليوم | م.ب في اليوم |\n|---|---|---|");
  for (const { name, rows, bytes } of grown.slice(0, 20))
    console.log(`| ${name} | ${day(rows)} | ${day(bytes / MB)} |`);
  const total = grown.reduce((sum, { bytes }) => sum + bytes, 0);
  console.log(`| كل الجداول | | ${day(total / MB)} |`);
}
