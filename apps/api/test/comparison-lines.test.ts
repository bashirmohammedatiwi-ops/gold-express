import { expect, test } from "vitest";
import { comparisonLines } from "../sweep/comparison-lines.ts";

const created = { statusCode: 201, body: '{"id":2}', id: "2" };

test("رقم الجلسة نفسه لا يصير مختلفاً إن وافق رقم الرحلة في أحد الطلبين", () => {
  const other = { ...created, id: "918" };
  for (const pair of [comparisonLines(created, other), comparisonLines(other, created)]) {
    expect(pair).toEqual(['201 {"id":2}', '201 {"id":2}']);
  }
});

test("تبقى فروق الحالة والرقم والمحتوى ظاهرة", () => {
  for (const change of [
    { statusCode: 403 },
    { body: '{"id":3}' },
    { body: '{"id":2,"more":true}' },
  ]) {
    const [first, second] = comparisonLines(created, { ...created, id: "918", ...change });
    expect(first).not.toBe(second);
  }
});

test("يبقى اختلاف الرقم المعاد من الطلب نفسه خاضعاً لقاعدة المقارنة المعتادة", () => {
  const [first, second] = comparisonLines(
    { ...created, body: '{"requested":2,"count":5}' },
    { ...created, id: "918", body: '{"requested":918,"count":5}' },
  );
  expect(first).toBe(second);
});
