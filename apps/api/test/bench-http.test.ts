/** اختبارات دورة حياة الخادمين دون تشغيل التطبيق أو الاتصال بقاعدة بيانات. */
import { Worker } from "node:worker_threads";
import { expect, test } from "vitest";
import { pilotHost, withPilotHttp } from "../bench/rush/pilot-http.ts";
import { pilotMode, restoreOptions } from "../bench/rush/pilot-mode.ts";

test("خيار HTTP يحفظ حجم التجربة ويُرفض خارج تجربة الاستعادة", () => {
  for (const mode of [undefined, "--full", "--all-delivered"]) {
    const args = mode ? [mode] : [];
    expect(restoreOptions(args)).toEqual({ mode, http: false });
    expect(restoreOptions(["--http", ...args])).toEqual({ mode, http: true });
    expect(restoreOptions([...args, "--http"])).toEqual({ mode, http: true });
    expect(() => pilotMode("pilot", ["--http", ...args])).toThrow("bench:pilot");
  }
  for (const args of [
    ["--http", "--http"],
    ["--http", "--all-deliver"],
    ["--full", "--http", "--all-delivered"],
  ])
    expect(() => restoreOptions(args)).toThrow("bench:restore");
});

test("لا يبدأ خادم لعنوان شبكة أو مستخدم إدارة أو قاعدة مختلفة", () => {
  const path = encodeURIComponent("/tmp/dahab-restore-Ab12Cd");
  const url = `postgres://dahab_app@${path}:55483/dahab_rehearsal`;
  for (const wrong of [
    url.replace(path, "127.0.0.1"),
    url.replace("dahab_app", "postgres"),
    url.replace("rehearsal", "other"),
    url.replace("55483", "5432"),
    `${url}?host=localhost`,
  ])
    expect(() => pilotHost(wrong, "")).toThrow();
});

function workers(second?: string, first?: string) {
  const all: Worker[] = [];
  const exited = new Set<Worker>();
  function spawn() {
    const ready =
      'parentPort.once("message", () => parentPort.close()); parentPort.postMessage(4201);';
    const code = `import { parentPort } from "node:worker_threads"; ${(all.length ? second : first) ?? ready}`;
    const worker = new Worker(new URL(`data:text/javascript,${encodeURIComponent(code)}`), {
      execArgv: [],
    });
    worker.once("exit", () => exited.add(worker));
    all.push(worker);
    return worker;
  }
  const closed = () => expect(all.map((worker) => exited.has(worker))).toEqual([true, true]);
  return { spawn, closed };
}

test("يمرّ طلبان متزامنان بالخادمين مع حفظ النص العربي والجلسة وعنوان كل فرع", async () => {
  const echo = `
    import {createServer} from "node:http";
    const server = createServer(async (req,res)=>{
      let json = "";
      for await (const chunk of req.setEncoding("utf8")) json += chunk;
      res.writeHead(201);
      res.end(JSON.stringify({
        port: server.address().port, address: req.headers["x-forwarded-for"],
        session: req.headers.cookie, parcel: JSON.parse(json),
      }));
    });
    server.listen(0, "127.0.0.1", () => parentPort.postMessage(server.address().port));
    parentPort.once("message", () => server.close(() => parentPort.close()));
  `;
  const { spawn, closed } = workers(echo, echo);
  await withPilotHttp(spawn, async (send) => {
    const replies = await Promise.all(
      [1, 2].map(async (i) => {
        const address = `10.0.0.${i}`;
        const headers = { cookie: `branch=${i}` };
        const payload = { name: `شحنة ${i}` };
        const result = await send({ method: "POST", path: "/scan", headers, payload }, address);
        expect(result.statusCode).toBe(201);
        const answer = JSON.parse(result.body);
        expect(answer).toMatchObject({ address, session: headers.cookie, parcel: payload });
        return answer.port;
      }),
    );
    expect(new Set(replies).size).toBe(2);
  });
  closed();
});

test("ينتظر خروج العاملين عند النجاح والفشل أثناء التجربة", async () => {
  for (const fails of [false, true]) {
    const { spawn, closed } = workers();
    const running = withPilotHttp(spawn, async () => {
      if (fails) throw new Error("pilot interrupted");
    });
    if (fails) await expect(running).rejects.toThrow("pilot interrupted");
    else await running;
    closed();
  }
});

test("فشل إقلاع أحدهما أو خروجه دون عنوان لا يترك العامل الآخر حياً", async () => {
  for (const code of [
    'throw new Error("startup failed")',
    "parentPort.close()",
    "parentPort.postMessage(-1)",
  ]) {
    const { spawn, closed } = workers(code);
    let ran = false;
    await expect(
      withPilotHttp(spawn, async () => {
        ran = true;
      }),
    ).rejects.toThrow();
    expect(ran).toBe(false);
    closed();
  }
});

test("فشل إغلاق خادم يمنع إعلان نجاح التجربة ولا يوقف إغلاق الآخر", async () => {
  const { spawn, closed } = workers(
    'parentPort.once("message", () => process.exit(2)); parentPort.postMessage(4202);',
  );
  await expect(withPilotHttp(spawn, async () => {})).rejects.toThrow("HTTP worker exited");
  closed();
});
