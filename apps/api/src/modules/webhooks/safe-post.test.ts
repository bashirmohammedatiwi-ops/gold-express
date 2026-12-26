import { createSocket } from "node:dgram";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { createResolver, isPublicAddress, lookupBy } from "./public-lookup.ts";
import { safePost, urlProblem } from "./safe-post.ts";

test.each([...["8.8.8.8", "1.1.1.1", "172.32.0.1", "2606:4700::1111", "2a00:1450:4001::1"]])(
  "%s على الإنترنت",
  (address) => expect(isPublicAddress(address)).toBe(true),
);

test.each([
  ...["127.0.0.1", "10.1.2.3", "172.16.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1"],
  ...["0.0.0.0", "224.0.0.1", "255.255.255.255", "::1", "::", "fe80::1", "fc00::1"],
  ...["::ffff:127.0.0.1", "::ffff:10.0.0.1", "64:ff9b::a00:1", "2002:7f00:1::", "2001:db8::1"],
])("%s ليس على الإنترنت", (address) => expect(isPublicAddress(address)).toBe(false));

test.each([
  ...["https://127.0.0.1/", "https://0x7f.1/", "https://2130706433/", "https://[::ffff:7f00:1]/"],
])("كتابة أخرى لعنوان داخلي: %s", (url) => expect(urlProblem(url, false)).not.toBeNull());

test("اسم جهازنا لا يُقرأ من hosts", async () => {
  // في إعدادات التجربة وحدها يُقبل localhost، وهنا هي مغلقة
  const result = await safePost("https://localhost.localdomain/", "{}", {}, false);
  expect(result.httpStatus).toBeNull();
});

describe("خادم الأسماء", () => {
  /** يجيب عن كل اسم بعنوانه في أوله، ولا يجيب عما أوله dead */
  const names = createSocket("udp4");
  let find: (name: string) => Promise<string>;
  beforeAll(async () => {
    names.on("message", (question, from) => {
      const label = question.subarray(13, 13 + (question[12] ?? 0)).toString();
      if (label.startsWith("dead")) return;
      names.send(answerWith(question, label.split("-").map(Number)), from.port, from.address);
    });
    await new Promise<void>((ready) => names.bind(0, "127.0.0.1", ready));
    const lookup = lookupBy(createResolver([`127.0.0.1:${(names.address() as AddressInfo).port}`]));
    find = (name) =>
      new Promise((resolve, reject) => {
        lookup(name, {}, (error, address) => (error ? reject(error) : resolve(String(address))));
      });
  });
  afterAll(() => {
    names.close();
  });

  test("عنوان عام يُقبل، واسم يشير إلى شبكتنا يُرفض لحظة الاتصال", async () => {
    expect(await find("8-8-8-8.shop.test")).toBe("8.8.8.8");
    await expect(find("10-0-0-1.shop.test")).rejects.toThrow();
    await expect(find("127-0-0-1.shop.test")).rejects.toThrow();
  });

  test("أسماء لا جواب لها لا تؤخر اسم تاجر آخر، وتقف عند مهلتها", async () => {
    const dead = Array.from({ length: 20 }, (_, n) =>
      find(`dead${n}.shop.test`).catch(({ code }) => code),
    );
    const start = performance.now();
    expect(await find("8-8-4-4.shop.test")).toBe("8.8.4.4");
    expect(performance.now() - start).toBeLessThan(500);
    expect(new Set(await Promise.all(dead))).toEqual(new Set(["ETIMEOUT"]));
    expect(performance.now() - start).toBeLessThan(9000);
  });
});

/** السؤال نفسه، ومعه سطر واحد فيه العنوان */
function answerWith(question: Buffer, address: number[]): Buffer {
  const end = question.indexOf(0, 12) + 5;
  const head = Buffer.from(question.subarray(0, end));
  head.writeUInt16BE(0x8180, 2);
  head.writeUInt16BE(1, 6);
  head.writeUInt16BE(0, 10);
  return Buffer.concat([
    head,
    Buffer.from([0xc0, 0x0c, 0, 1, 0, 1, 0, 0, 0, 1, 0, 4]),
    Buffer.from(address),
  ]);
}
