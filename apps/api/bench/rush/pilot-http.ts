/** خادمان محليان لتجربة الاستعادة. لا يتصل العامل بقاعدة الإدارة ولا يرث إعدادات المشغّل. */
import assert from "node:assert/strict";
import { Agent, request } from "node:http";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";
import { benchConfig } from "../bench-config.ts";
import type { Ask } from "./servers.ts";

const HOST = "127.0.0.1";
const POOL = 5;
const HOSTS = 2;
const ROLE = "restore-http";
const TIMEOUT = 30_000;

export function pilotHost(database: string, key: string) {
  const url = new URL(database);
  const folder = decodeURIComponent(url.hostname);
  assert.match(folder, /^\/(private\/)?tmp\/dahab-restore-[A-Za-z0-9]+$/);
  assert.equal(url.protocol, "postgres:");
  assert.equal(url.username, "dahab_app");
  assert.equal(url.pathname, "/dahab_rehearsal");
  assert.equal(url.port, "55483");
  assert.ok(!url.search && !url.hash);
  const config = benchConfig(database, Buffer.from(key, "base64"), `${folder}/files`);
  return new Worker(new URL(import.meta.url), {
    env: { NODE_ENV: "test" },
    execArgv: [],
    workerData: { role: ROLE, config },
  });
}

if (!isMainThread && workerData?.role === ROLE) {
  const port = parentPort;
  assert.ok(port);
  const { buildApp } = await import("../../src/app.ts");
  const config: ReturnType<typeof benchConfig> = workerData.config;
  const app = await buildApp({
    ...config,
    SECRETS_KEYS: [Buffer.from(config.SECRETS_KEYS[0])],
    DB_POOL_SIZE: POOL,
    TRUST_PROXY: HOST,
  });
  try {
    await app.listen({ host: HOST, port: 0 });
    const address = app.server.address();
    assert.ok(address && typeof address !== "string" && address.address === HOST);
    const closing = new Promise<void>((resolve) => port.once("message", () => resolve()));
    port.postMessage(address.port);
    await closing;
  } finally {
    await app.close();
    port.close();
  }
}

export type PilotSend = (
  input: Ask,
  address: string,
) => Promise<{ statusCode: number; body: string }>;

function transport(agent: Agent, ports: number[]): PilotSend {
  // مثل موزّع الخدمة، نرسل الطلب إلى الأقل انشغالاً حتى إن كان الآخر ينتظر قفلاً.
  const peers = ports.map((port) => ({ port, active: 0 }));
  return async ({ method, path, headers, payload }, address) => {
    const peer = peers.reduce((a, b) => (a.active <= b.active ? a : b));
    const body = payload === undefined ? undefined : JSON.stringify(payload);
    peer.active++;
    try {
      return await new Promise((resolve, reject) => {
        const sent = request(
          {
            agent,
            host: HOST,
            port: peer.port,
            method,
            path,
            headers: {
              ...headers,
              "x-forwarded-for": address,
              ...(body && {
                "content-type": "application/json",
                "content-length": Buffer.byteLength(body),
              }),
            },
          },
          (response) => {
            const chunks: Buffer[] = [];
            response.on("data", (chunk: Buffer) => chunks.push(chunk));
            response.once("error", reject);
            response.once("end", () =>
              resolve({
                statusCode: response.statusCode ?? 0,
                body: Buffer.concat(chunks).toString("utf8"),
              }),
            );
          },
        );
        sent.once("error", reject);
        sent.setTimeout(TIMEOUT, () => sent.destroy(new Error("local HTTP timeout")));
        sent.end(body);
      });
    } finally {
      peer.active--;
    }
  };
}

/** نراقب الخروج قبل انتظار الجاهزية حتى لو خرج العامل من دون إرسال عنوانه. */
function observe(worker: Worker) {
  let listening = false;
  let closing = false;
  let failure: Error | undefined;
  const exited = new Promise<void>((resolve) => {
    worker.once("exit", (code) => {
      if (!closing || code !== 0) failure ??= new Error(`HTTP worker exited (${code})`);
      resolve();
    });
  });
  const ready = new Promise<number>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("HTTP worker startup timeout")), TIMEOUT);
    worker.once("error", (error) => {
      failure = error instanceof Error ? error : new Error("HTTP worker failed", { cause: error });
      reject(failure);
    });
    worker.once("message", (port: unknown) => {
      clearTimeout(timer);
      if (typeof port !== "number" || !Number.isInteger(port) || port < 1 || port > 65535)
        return reject(new Error("invalid local HTTP port"));
      listening = true;
      resolve(port);
    });
    void exited.then(() => {
      clearTimeout(timer);
      reject(failure);
    });
  });
  async function stop() {
    closing = true;
    if (!listening) await worker.terminate();
    else if (worker.threadId !== -1) worker.postMessage("close");
    const timer = setTimeout(() => {
      failure = new Error("HTTP worker shutdown timeout");
      void worker.terminate();
    }, TIMEOUT);
    await exited;
    clearTimeout(timer);
    if (failure) throw failure;
  }
  return { ready, stop };
}

export async function withPilotHttp(spawn: () => Worker, run: (send: PilotSend) => Promise<void>) {
  const workers: ReturnType<typeof observe>[] = [];
  const agent = new Agent({ keepAlive: true, maxSockets: 50 });
  let stopped: PromiseSettledResult<void>[];
  try {
    const ports = await Promise.all(
      Array.from({ length: HOSTS }, async () => {
        const worker = observe(spawn());
        workers.push(worker);
        return worker.ready;
      }),
    );
    console.log(JSON.stringify({ servers: HOSTS, poolPerServer: POOL, transport: "http" }));
    await run(transport(agent, ports));
  } finally {
    agent.destroy();
    stopped = await Promise.allSettled(workers.map((worker) => worker.stop()));
  }
  for (const result of stopped) if (result.status === "rejected") throw result.reason;
}
