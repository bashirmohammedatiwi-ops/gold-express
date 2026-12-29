import { expect, test } from "vitest";
import { fadingOf } from "./merchant-fading.ts";

const usually = (count: number, last: number) => [...Array(11).fill(count), last];

test("من يرسل كل يوم يُنبَّه عنه بعد ثلاثة أيام، ومن يرسل أربعاً في الأسبوع بعد ستة", () => {
  expect(fadingOf(usually(70, 40), 2)).toBeNull();
  expect(fadingOf(usually(70, 40), 3)).toEqual({ kind: "silent", usual: 70, days: 3 });
  expect(fadingOf(usually(4, 3), 5)).toBeNull();
  expect(fadingOf(usually(4, 1), 6)).toEqual({ kind: "silent", usual: 4, days: 6 });
});

test("نزل إلى نصف معتاده وهو ما زال يرسل", () => {
  expect(fadingOf(usually(20, 11), 0)).toBeNull();
  expect(fadingOf(usually(20, 10), 0)).toEqual({ kind: "fewer", usual: 20, last: 10 });
});

test("أسبوع عروض أو أسبوع عيد لا يغير المعتاد، ومن لا معتاد له لا يُنبَّه عنه", () => {
  expect(fadingOf([20, 20, 20, 20, 20, 0, 20, 20, 90, 20, 20, 18], 0)).toBeNull();
  expect(fadingOf(usually(3, 0), 30)).toBeNull();
  expect(fadingOf([0, 0, 0, 0, 0, 0, 0, 0, 0, 40, 40, 2], 1)).toBeNull();
  expect(fadingOf(Array(12).fill(0), null)).toBeNull();
});
