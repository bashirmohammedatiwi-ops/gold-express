/** ما تأخذه السيرفرات والقاعدة وهي تعمل: ذاكرة كل سيرفر، واتصالاته، وكم كبر كل جدول */
import { readFile } from "node:fs/promises";
import { cpus } from "node:os";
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
  /** ثواني المعالج منذ أقلع الجهاز: كله، ثم ما أخذه القياس بسيرفراته وقاعدته */
  busy: number;
  ours: number;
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

const busySeconds = () =>
  cpus().reduce((sum, { times }) => sum + times.user + times.nice + times.sys + times.irq, 0) /
  1000;

export class Watch {
  readonly #servers: Servers;
  readonly #samples: Sample[] = [];
  /** كم انتظر كل طلب، ومتى كان موعده بالدقائق */
  readonly #waits: { minute: number; waited: number }[] = [];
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

  asked(second: number, waited: number): void {
    this.#waits.push({ minute: second / 60, waited });
  }

  start(): void {
    this.#startedAt = performance.now();
    this.#timer = setInterval(() => void this.look(), EVERY);
  }

  async look(): Promise<void> {
    const minute = (performance.now() - this.#startedAt) / 60_000;
    const { all, working } = await this.#connections();
    const { servers, database } = await this.work();
    const { user, system } = process.cpuUsage();
    this.#samples.push({
      ...{ minute, busy: busySeconds() },
      ours: servers + database + (user + system) / 1_000_000,
      memory: await Promise.all(this.#servers.pids().map(memoryOf)),
      ...{ connections: all, working },
    });
  }

  stop(): void {
    clearInterval(this.#timer);
  }

  /**
   * سطر كل عُشر من المدة، ومعه الأعلى فيه. ما أخذه غيرنا من الجهاز يقول هل البطء من عملنا:
   * دقائق أخذ فيها برنامج آخر معالجين لا يُحكم بها.
   */
  print(): void {
    console.log(
      "\n| حتى الدقيقة | المعتاد والأبطأ 5% (م.ث) | ذاكرة السيرفرين (م.ب) | الاتصالات | العاملة منها | معالجات أخذها القياس | وغيره |",
    );
    console.log("|---|---|---|---|---|---|---|");
    const each = Math.max(2, Math.ceil(this.#samples.length / 10));
    for (let at = 0; at < this.#samples.length - 1; at += each) {
      // آخر كل جزء أول ما بعده، فلا تضيع مدة بينهما
      const part = this.#samples.slice(at, at + each + 1);
      const [first, last] = [part[0], part.at(-1)];
      if (!first || !last) continue;
      const most = (of: (sample: Sample) => number) => Math.max(...part.map(of));
      const memory = first.memory.map((_, server) => most((s) => s.memory[server] ?? 0));
      const waits = this.#waits
        .filter(({ minute }) => minute >= first.minute && minute < last.minute)
        .map(({ waited }) => waited)
        .toSorted((a, b) => a - b);
      const of = (share: number) => Math.round(waits[Math.floor(waits.length * share)] ?? 0);
      const ours = (last.ours - first.ours) / ((last.minute - first.minute) * 60);
      const all = (last.busy - first.busy) / ((last.minute - first.minute) * 60);
      console.log(
        `| ${last.minute.toFixed(1)} | ${of(0.5)} و${of(0.95)} | ${memory.join(" و")} | ${most((s) => s.connections)} | ${most((s) => s.working)} | ${ours.toFixed(1)} | ${Math.max(0, all - ours).toFixed(1)} |`,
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
