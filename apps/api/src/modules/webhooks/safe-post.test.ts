import { expect, test } from "vitest";
import { isPublicAddress, safePost, urlProblem } from "./safe-post.ts";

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

test("اسم يشير إلى شبكتنا يُرفض عند الاتصال", async () => {
  // في إعدادات التجربة وحدها يُقبل localhost، وهنا هي مغلقة
  const result = await safePost("https://localhost.localdomain/", "{}", {}, false);
  expect(result.httpStatus).toBeNull();
});
