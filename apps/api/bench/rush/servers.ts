/** سيرفران كاملان، كل منهما برنامج وحده كما في النشر، وموزع يرسل إلى العامل منهما */
import { type ChildProcess, spawn } from "node:child_process";
import { once } from "node:events";
import { Agent, request } from "node:http";

import { PORTAL_ORIGIN } from "../bench-config.ts";
import { APP_URL } from "../env.ts";
import { ORIGIN, SECRETS_KEY, someAddress } from "../harness.ts";

const PORTS = [4201, 4202];
export const SERVER_NAME = "bench_server";
/** عبر PgBouncer إن كُتب عنوانه */
const DATABASE_URL = process.env.RUSH_DATABASE_URL ?? APP_URL;
const START_WITHIN = 30_000;
/** ما يعيده الهاتف أو نظام التاجر إذا انقطع الاتصال، وكم ينتظر بين مرتين */
const TRIES = 20;
const TRY_AFTER = 250;

interface Server {
  port: number;
  process: ChildProcess;
  isUp: boolean;
}
export interface Ask {
  method: "GET" | "POST";
  path: string;
  headers: Record<string, string>;
  payload?: object | undefined;
}
export interface Answer {
  status: number;
  body: string;
  /** مرات انقطع فيها قبل أن يصل الجواب */
  cuts: number;
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export class Servers {
  readonly #all: Server[] = [];
  readonly #agent = new Agent({ keepAlive: true, maxSockets: 500 });
  #turn = 0;

  async start(): Promise<void> {
    await Promise.all(PORTS.map((port) => this.#start(port)));
  }

  /** أرقام برامجها في الجهاز، لقياس ذاكرتها */
  pids(): number[] {
    return this.#all.flatMap(({ process: { pid } }) => pid ?? []);
  }

  async #start(port: number): Promise<void> {
    const child = spawn(process.execPath, ["src/main.ts"], {
      stdio: ["ignore", "ignore", "inherit"],
      env: {
        ...process.env,
        ...{ NODE_ENV: "production", DATABASE_URL, SECRETS_KEY, PORT: String(port) },
        ...{
          WEB_ORIGIN: ORIGIN,
          PORTAL_ORIGIN,
          TRUST_PROXY: "127.0.0.1",
          DB_POOL_SIZE: "30",
        },
        // به تُعرف اتصالاتهما من اتصالات القياس نفسه
        PGAPPNAME: SERVER_NAME,
      },
    });
    // قياس توقف وسطه لا يترك سيرفره يعمل، فيجد الذي بعده منفذه مشغولاً
    process.once("exit", () => child.kill());
    const server = { port, process: child, isUp: false };
    this.#all.push(server);
    const health: Ask = { method: "GET", path: "/api/health", headers: {} };
    for (const until = Date.now() + START_WITHIN; Date.now() < until; await pause(100)) {
      const answer = await this.#send(server, health).catch(() => null);
      if (answer?.status !== 200) continue;
      server.isUp = true;
      return;
    }
    throw new Error(`server ${port} did not start`);
  }

  /** ينقطع وسط ما يعمله، كأن الجهاز انطفأ. ثم يعود بعد مدة */
  async crash(returnAfter: number): Promise<void> {
    const server = this.#all.shift();
    if (!server) return;
    server.process.kill("SIGKILL");
    await once(server.process, "exit");
    await pause(returnAfter);
    await this.#start(server.port);
  }

  /** من انقطع عليه الاتصال يعيد الطلب نفسه برقمه نفسه، فيصل إلى السيرفر الآخر */
  async ask(ask: Ask): Promise<Answer> {
    for (let cuts = 0; cuts < TRIES; cuts++) {
      const working = this.#all.filter(({ isUp }) => isUp);
      const server = working[this.#turn++ % working.length];
      if (server) {
        try {
          return { ...(await this.#send(server, ask)), cuts };
        } catch {
          // السيرفر الذي سقط يخرج من الدور، ويرجع ببداية جديدة
          if (server.process.exitCode !== null || server.process.signalCode) server.isUp = false;
        }
      }
      await pause(TRY_AFTER);
    }
    throw new Error(`${ask.method} ${ask.path}: no answer after ${TRIES} tries`);
  }

  #send({ port }: Server, ask: Ask): Promise<Omit<Answer, "cuts">> {
    const { method, path, headers, payload } = ask;
    const body = payload && JSON.stringify(payload);
    return new Promise((resolve, reject) => {
      const sent = request(
        {
          ...{ port, method, path, agent: this.#agent },
          headers: {
            ...headers,
            "x-forwarded-for": someAddress(),
            ...(body && { "content-type": "application/json" }),
          },
        },
        (response) => {
          const parts: Buffer[] = [];
          response.on("data", (part: Buffer) => parts.push(part));
          response.on("error", reject);
          response.on("end", () =>
            resolve({ status: response.statusCode ?? 0, body: Buffer.concat(parts).toString() }),
          );
        },
      );
      sent.on("error", reject);
      sent.end(body);
    });
  }

  async stop(): Promise<void> {
    this.#agent.destroy();
    await Promise.all(
      this.#all.map(async ({ process: child }) => {
        const ended = once(child, "exit");
        child.kill("SIGTERM");
        await ended;
      }),
    );
  }
}
